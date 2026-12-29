import { Hono } from 'hono';
import {
  CheckoutSchema,
  calculateStoreCheckoutTotals,
  resolveUnitPriceCents,
  type OrderDTO,
  type WholesaleTier,
} from '@easyshop/shared';
import {
  unwrapJoinedRecord,
  validateCartLinesBeforeCheckout,
  validateShippingAddressFields,
} from '../lib/cart-checkout-policy.js';
import {
  assertOrderBelongsToCustomer,
  buildCustomerIdempotencyKeys,
  scopeCheckoutIdempotencyKey,
} from '../lib/checkout-security.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapOrderRow } from '../lib/mappers.js';
import { createNotificationWithPush } from '../lib/push-notifications.js';
import { createAdminClient } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { checkoutLimiter } from '../middleware/limiters.js';
import type { AppEnv } from '../lib/types.js';
import { findActiveCart } from './cart.js';

export const checkoutRoutes = new Hono<AppEnv>();

interface PreparedStoreBatch {
  storeId: string;
  storeName: string;
  storeSlug: string;
  ownerId: string | null;
  discountId: string | null;
  discountCents: number;
  orderPayload: Record<string, unknown>;
  itemPayloads: Record<string, unknown>[];
}

// SEC-22 (2026-12-22): identity BEFORE the brake — a 401 must never consume
// IP budget; the 6/min/IP cap then rates every attempt including idempotent
// replays (a real shopper retries at most a couple of times per minute).
checkoutRoutes.post('/checkout', requireAuth, checkoutLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const body = (await parseJsonBody(c, CheckoutSchema as never)) as {
    idempotencyKey: string;
    paymentMethod?: 'cod' | 'simulated_card';
    shippingAddress?: Record<string, unknown>;
    discountCodesByStore?: Record<string, string>;
    notes?: string;
  };
  const paymentMethod = body.paymentMethod ?? 'cod';
  const admin = createAdminClient(c.env);

  const scopedIdempotencyKey = scopeCheckoutIdempotencyKey(userId, body.idempotencyKey);
  const candidateIdempotencyKeys = buildCustomerIdempotencyKeys(userId, body.idempotencyKey);

  // Idempotency replay (strictly scoped to authenticated customer)
  const { data: existingOrders } = await admin
    .from('orders')
    .select('*, stores(name, slug)')
    .eq('customer_id', userId)
    .in('idempotency_key', candidateIdempotencyKeys);

  if (existingOrders && existingOrders.length > 0) {
    const orderIds = existingOrders.map((o) => String(o.id));
    const { data: itemRows } = await admin.from('order_items').select('*').in('order_id', orderIds);
    const itemsByOrder = new Map<string, Record<string, unknown>[]>();
    for (const it of itemRows ?? []) {
      const list = itemsByOrder.get(String(it.order_id)) ?? [];
      list.push(it);
      itemsByOrder.set(String(it.order_id), list);
    }
    const mapped: OrderDTO[] = existingOrders.map((o) =>
      mapOrderRow(o, itemsByOrder.get(String(o.id)) ?? [])
    );
    return jsonOk(c, { orders: mapped });
  }

  const cart = await findActiveCart(c.env, userId, c.get('guestToken'));
  if (!cart) throw new ApiError(400, 'EMPTY_CART', 'Your cart is empty');

  const { data: cartItems, error: ciErr } = await admin
    .from('cart_items')
    .select('*, products(*), product_variants(*), stores(id, name, slug, owner_id, status)')
    .eq('cart_id', cart.id);

  if (ciErr) throw new ApiError(500, 'DB_ERROR', ciErr.message);
  if (!cartItems || cartItems.length === 0) throw new ApiError(400, 'EMPTY_CART', 'Your cart is empty');

  // Pre-flight line, variant, service slot, and aggregated physical stock checks across ALL stores
  const lineCheck = validateCartLinesBeforeCheckout(cartItems);
  if (!lineCheck.ok) {
    throw new ApiError(lineCheck.status, lineCheck.code, lineCheck.message);
  }

  const hasPhysical = cartItems.some((ci) => {
    const p = unwrapJoinedRecord(ci.products);
    return (p?.fulfillment_type ?? 'physical') === 'physical';
  });
  if (hasPhysical) {
    const addrError = validateShippingAddressFields(body.shippingAddress);
    if (addrError) {
      throw new ApiError(400, 'INVALID_SHIPPING_ADDRESS', addrError);
    }
  }

  const groups = new Map<string, Record<string, unknown>[]>();
  for (const ci of cartItems) {
    const sid = String(ci.store_id);
    const arr = groups.get(sid) ?? [];
    arr.push(ci);
    groups.set(sid, arr);
  }

  // Pre-compute shipping, tax, and promo validation across ALL stores BEFORE writing any order.
  const preparedBatches: PreparedStoreBatch[] = [];
  for (const [storeId, groupItems] of groups.entries()) {
    const storeMeta = unwrapJoinedRecord(groupItems[0]?.stores) ?? {};
    const storeName = String(storeMeta.name ?? 'Store');
    const storeSlug = String(storeMeta.slug ?? '');
    const storeOwnerId = storeMeta.owner_id ? String(storeMeta.owner_id) : null;

    const { data: sp } = await admin
      .from('shipping_profiles')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_default', true)
      .maybeSingle();

    const shippingProfile = sp
      ? {
          flatRateCents: Number(sp.flat_rate_cents ?? 0),
          freeShippingThresholdCents:
            sp.free_shipping_threshold_cents != null ? Number(sp.free_shipping_threshold_cents) : null,
          taxRateBps: Number(sp.tax_rate_bps ?? 0),
        }
      : null;

    let discountRow: Record<string, unknown> | null = null;
    const rawCode = body.discountCodesByStore?.[storeId]?.trim().toUpperCase();
    if (rawCode) {
      const { data: d } = await admin
        .from('discounts')
        .select('*')
        .eq('store_id', storeId)
        .eq('code', rawCode)
        .eq('is_active', true)
        .maybeSingle();
      if (!d) {
        throw new ApiError(
          400,
          'INVALID_DISCOUNT',
          `Promo code "${rawCode}" was not found or is inactive for ${storeName}.`
        );
      }
      discountRow = d;
    }

    const pricedInputs = groupItems.map((ci) => {
      const p = unwrapJoinedRecord(ci.products) ?? {};
      const v = unwrapJoinedRecord(ci.product_variants);
      const tiers = Array.isArray(p.wholesale_tiers) ? (p.wholesale_tiers as WholesaleTier[]) : [];
      const qty = Number(ci.quantity ?? 1);
      const unit = resolveUnitPriceCents({
        basePriceCents: Number(p.price_cents ?? 0),
        variantPriceCents: v ? Number(v.price_cents ?? 0) : null,
        wholesaleTiers: tiers,
        quantity: qty,
      });
      return {
        ci,
        p,
        v,
        qty,
        unit,
        fulfillmentType: (p.fulfillment_type as 'physical' | 'digital' | 'service') ?? 'physical',
      };
    });

    const totals = calculateStoreCheckoutTotals({
      items: pricedInputs.map((x) => ({
        basePriceCents: x.unit,
        quantity: x.qty,
        fulfillmentType: x.fulfillmentType,
      })),
      shippingProfile,
      discount: discountRow
        ? {
            code: String(discountRow.code),
            type: String(discountRow.type) as 'percentage' | 'fixed',
            value: Number(discountRow.value),
            minOrderCents: Number(discountRow.min_order_cents ?? 0),
            maxUses: discountRow.max_uses != null ? Number(discountRow.max_uses) : null,
            usedCount: Number(discountRow.used_count ?? 0),
            isActive: Boolean(discountRow.is_active),
            expiresAt: (discountRow.expires_at as string | null) ?? null,
          }
        : null,
    });

    if (rawCode && discountRow && totals.discountCents <= 0) {
      throw new ApiError(
        400,
        'DISCOUNT_INELIGIBLE',
        `Promo code "${rawCode}" does not meet order requirements for ${storeName}.`
      );
    }

    const orderPayload = {
      store_id: storeId,
      customer_id: userId,
      idempotency_key: scopedIdempotencyKey,
      status: 'confirmed',
      payment_method: paymentMethod,
      payment_status: paymentMethod === 'simulated_card' ? 'paid' : 'pending',
      subtotal_cents: totals.subtotalCents,
      discount_cents: totals.discountCents,
      shipping_cents: totals.shippingCents,
      tax_cents: totals.taxCents,
      total_cents: totals.totalCents,
      discount_code: totals.discountCents > 0 && discountRow ? String(discountRow.code) : null,
      discount_id: totals.discountCents > 0 && discountRow ? String(discountRow.id) : null,
      shipping_address: body.shippingAddress ?? null,
      notes: body.notes ?? null,
    };
    const itemPayloads = pricedInputs.map((line) => ({
      product_id: String(line.p.id),
      variant_id: line.v ? String(line.v.id) : null,
      title: String(line.p.title),
      variant_title: line.v ? String(line.v.title) : null,
      fulfillment_type: line.fulfillmentType,
      quantity: line.qty,
      unit_price_cents: line.unit,
      line_total_cents: line.unit * line.qty,
      digital_download_url:
        line.fulfillmentType === 'digital' ? ((line.p.digital_file_url as string | null) ?? null) : null,
      service_slot: (line.ci.service_slot as Record<string, unknown> | null) ?? null,
    }));

    preparedBatches.push({
      storeId,
      storeName,
      storeSlug,
      ownerId: storeOwnerId,
      discountId: totals.discountCents > 0 && discountRow ? String(discountRow.id) : null,
      discountCents: totals.discountCents,
      orderPayload,
      itemPayloads,
    });
  }

  // Commit each prepared store batch; if any later batch fails (e.g. concurrent stock race),
  // run compensation rollback on previously committed orders in this batch so multi-store checkouts
  // never strand a half-completed cart with duplicate-replay hazards.
  const createdOrders: OrderDTO[] = [];
  const committedMeta: Array<{ orderId: string; discountId: string | null; discountCents: number; paymentMethod: string; items: Record<string, unknown>[] }> = [];

  for (const batch of preparedBatches) {
    try {
      const { data: rpcResult, error: rpcErr } = await admin.rpc('create_store_order_atomic', {
        p_order: batch.orderPayload,
        p_items: batch.itemPayloads,
      });
      if (rpcErr) {
        const msg = String(rpcErr.message ?? '');
        if (msg.includes('INSUFFICIENT_STOCK')) {
          throw new ApiError(409, 'INSUFFICIENT_STOCK', msg);
        }
        if (msg.includes('IDEMPOTENCY_CONFLICT')) {
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'This checkout request key conflicts with another order. Please retry with a fresh checkout.'
          );
        }
        if (msg.includes('DISCOUNT_EXHAUSTED')) {
          throw new ApiError(
            409,
            'DISCOUNT_EXHAUSTED',
            'The promo code reached its usage limit before checkout completed. Remove it or try another code.'
          );
        }
        throw new ApiError(500, 'DB_ERROR', msg || 'Failed to create order');
      }
      const result = (rpcResult ?? {}) as {
        replayed?: boolean;
        order?: Record<string, unknown>;
        items?: Record<string, unknown>[];
      };
      if (!result.order) {
        throw new ApiError(500, 'DB_ERROR', 'Order creation returned no order');
      }
      assertOrderBelongsToCustomer(result.order, userId);
      const mappedOrder = mapOrderRow(
        { ...result.order, stores: { name: batch.storeName, slug: batch.storeSlug } },
        result.items ?? []
      );
      createdOrders.push(mappedOrder);
      if (!result.replayed && batch.ownerId) {
        // The seller was never told about a new order on mobile. Notify the
        // store owner (in-app row + push) once per committed order.
        await createNotificationWithPush(admin, {
          userId: batch.ownerId,
          storeId: batch.storeId,
          type: 'new_order',
          title: `New order #${mappedOrder.orderNumber} in ${batch.storeName}`,
          body: `${mappedOrder.items.length} item(s) · total ${(mappedOrder.totalCents / 100).toFixed(2)}`,
          link: `/seller?storeId=${batch.storeId}&tab=orders`,
        });
      }
      if (!result.replayed) {
        committedMeta.push({
          orderId: mappedOrder.id,
          discountId: batch.discountId,
          discountCents: batch.discountCents,
          paymentMethod,
          items: batch.itemPayloads,
        });
      }
    } catch (err) {
      for (const prev of committedMeta.reverse()) {
        try {
          // cancel_order_restock was dropped in 2002_superseded_rpcs.sql. Cancel the
          // order and clear idempotency_key in one conditional update so a failed cancel
          // never strips replay protection or triggers a duplicate charge on retry.
          const { data: cancelledOrder, error: cancelErr } = await admin
            .from('orders')
            .update({
              status: 'cancelled',
              payment_status: prev.paymentMethod === 'simulated_card' ? 'refunded' : 'pending',
              idempotency_key: null,
            })
            .eq('id', prev.orderId)
            .eq('customer_id', userId)
            .in('status', ['pending', 'confirmed', 'processing'])
            .select('id')
            .maybeSingle();
          if (cancelErr || !cancelledOrder) {
            continue;
          }
          for (const item of prev.items) {
            if (String(item.fulfillment_type ?? 'physical') !== 'physical') continue;
            const qty = Number(item.quantity ?? 0);
            if (qty <= 0) continue;
            await admin.rpc('restore_stock_atomic', {
              p_product_id: String(item.product_id),
              p_variant_id: item.variant_id ? String(item.variant_id) : null,
              p_quantity: qty,
            });
          }
          if (prev.discountId && prev.discountCents > 0) {
            const { data: discount } = await admin
              .from('discounts')
              .select('id, used_count')
              .eq('id', prev.discountId)
              .maybeSingle();
            if (discount) {
              await admin
                .from('discounts')
                .update({ used_count: Math.max(0, Number(discount.used_count ?? 0) - 1) })
                .eq('id', discount.id);
            }
          }
        } catch {
          // Best-effort compensation; continue rolling back remaining orders in the batch.
        }
      }
      throw err;
    }
  }

  await admin.from('cart_items').delete().eq('cart_id', cart.id);
  await admin.from('carts').update({ status: 'converted' }).eq('id', cart.id);

  return jsonOk(c, { orders: createdOrders }, 201);
});
