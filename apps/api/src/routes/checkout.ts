import { Hono } from 'hono';
import {
  CheckoutSchema,
  calculateStoreCheckoutTotals,
  resolveUnitPriceCents,
  type OrderDTO,
  type WholesaleTier,
} from '@easyshop/shared';
import { findUnavailableCartItem } from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapOrderRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import type { AppEnv } from '../lib/types.js';
import { findActiveCart } from './cart.js';

export const checkoutRoutes = new Hono<AppEnv>();

checkoutRoutes.post('/checkout', requireAuth, async (c) => {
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

  // Idempotency replay
  const { data: existingOrders } = await admin
    .from('orders')
    .select('*, stores(name, slug)')
    .eq('customer_id', userId)
    .eq('idempotency_key', body.idempotencyKey);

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

  const unavailable = findUnavailableCartItem(cartItems as Array<{ products?: Record<string, unknown> | null; stores?: Record<string, unknown> | null }>);
  if (unavailable) {
    throw new ApiError(
      409,
      'PRODUCT_UNAVAILABLE',
      `"${unavailable.title}" is no longer available for checkout. Please remove it from your cart.`
    );
  }

  const hasPhysical = cartItems.some((ci) => {
    const p = ci.products as Record<string, unknown> | null;
    return (p?.fulfillment_type ?? 'physical') === 'physical';
  });
  if (hasPhysical && !body.shippingAddress) {
    throw new ApiError(400, 'SHIPPING_ADDRESS_REQUIRED', 'Shipping address is required for physical items');
  }

  const groups = new Map<string, Record<string, unknown>[]>();
  for (const ci of cartItems) {
    const sid = String(ci.store_id);
    const arr = groups.get(sid) ?? [];
    arr.push(ci);
    groups.set(sid, arr);
  }

  const createdOrders: OrderDTO[] = [];

  for (const [storeId, groupItems] of groups.entries()) {
    const storeMeta = (groupItems[0]?.stores as Record<string, unknown> | null) ?? {};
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
      discountRow = d ?? null;
    }

    const pricedInputs = groupItems.map((ci) => {
      const p = ci.products as Record<string, unknown>;
      const v = (ci.product_variants as Record<string, unknown> | null) ?? null;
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

    // ATOMIC ORDER WRITE — order + items + stock + discount + notification in
    // ONE SQL transaction (migration 2001). Fixes: stock loss when a failure
    // hit between the old decrement-then-insert steps, digital/service lines
    // draining stock_qty, and concurrent same-idempotency-key checkouts
    // (unique_violation replay path returns the winner instead of erroring).
    const orderPayload = {
      store_id: storeId,
      customer_id: userId,
      idempotency_key: body.idempotencyKey,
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

    const { data: rpcResult, error: rpcErr } = await admin.rpc('create_store_order_atomic', {
      p_order: orderPayload,
      p_items: itemPayloads,
    });
    if (rpcErr) {
      const msg = String(rpcErr.message ?? '');
      if (msg.includes('INSUFFICIENT_STOCK')) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK', msg);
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

    createdOrders.push(
      mapOrderRow({ ...result.order, stores: { name: storeMeta.name, slug: storeMeta.slug } }, result.items ?? [])
    );
  }

  await admin.from('cart_items').delete().eq('cart_id', cart.id);
  await admin.from('carts').update({ status: 'converted' }).eq('id', cart.id);

  return jsonOk(c, { orders: createdOrders }, 201);
});
