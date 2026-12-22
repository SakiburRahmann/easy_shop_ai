import { Hono } from 'hono';
import {
  AddCartItemSchema,
  MergeGuestCartSchema,
  UpdateCartItemSchema,
  calculateDiscountCents,
  calculateStoreCheckoutTotals,
  resolveUnitPriceCents,
  type CartDTO,
  type CartItemDTO,
  type CartStoreBreakdownDTO,
  type WholesaleTier,
} from '@easyshop/shared';
import { z } from 'zod';
import {
  checkInventoryLimit,
  computeMergedCartQuantity,
  isValidUuid,
  resolveAvailableStock,
  serviceSlotKey,
  unwrapJoinedRecord,
} from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { createAdminClient } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { cartWriteLimiter, discountValidateLimiter } from '../middleware/limiters.js';
import type { AppEnv, Env } from '../lib/types.js';
import { findUnavailableCartItem } from '../lib/cart-checkout-policy.js';

export const cartRoutes = new Hono<AppEnv>();

const GUEST_TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function isValidCartGuestToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && GUEST_TOKEN_FORMAT_RE.test(token.trim());
}

export async function findActiveCart(
  env: Env,
  userId: string | null,
  guestToken: string | null
): Promise<{ id: string } | null> {
  const admin = createAdminClient(env);
  if (userId) {
    const { data } = await admin
      .from('carts')
      .select('id')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  if (isValidCartGuestToken(guestToken)) {
    const { data } = await admin
      .from('carts')
      .select('id')
      .eq('guest_token', guestToken.trim())
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  return null;
}

export async function getOrCreateActiveCart(
  env: Env,
  userId: string | null,
  guestToken: string | null
): Promise<{ id: string }> {
  const existing = await findActiveCart(env, userId, guestToken);
  if (existing) return existing;

  const admin = createAdminClient(env);
  const { data, error } = await admin
    .from('carts')
    .insert(userId ? { user_id: userId, status: 'active' } : { guest_token: guestToken, status: 'active' })
    .select('id')
    .single();
  if (error || !data) throw new ApiError(500, 'DB_ERROR', error?.message ?? 'Failed to create cart');
  return data;
}

export async function buildCartDTO(
  env: Env,
  cartId: string | null,
  discountCodesByStore: Record<string, string> = {}
): Promise<CartDTO> {
  if (!cartId) {
    return {
      id: null,
      items: [],
      stores: [],
      totals: {
        itemCount: 0,
        subtotalCents: 0,
        discountCents: 0,
        shippingCents: 0,
        taxCents: 0,
        totalCents: 0,
      },
    };
  }

  const admin = createAdminClient(env);
  const { data: rawItems, error } = await admin
    .from('cart_items')
    .select(
      '*, products(id, slug, title, images, price_cents, stock_qty, track_inventory, fulfillment_type, wholesale_tiers, status), product_variants(id, title, price_cents, stock_qty), stores(id, slug, name, logo_url, currency, status)'
    )
    .eq('cart_id', cartId)
    .order('created_at', { ascending: true });

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!rawItems || rawItems.length === 0) {
    return {
      id: cartId,
      items: [],
      stores: [],
      totals: {
        itemCount: 0,
        subtotalCents: 0,
        discountCents: 0,
        shippingCents: 0,
        taxCents: 0,
        totalCents: 0,
      },
    };
  }

  const storeIds = [...new Set(rawItems.map((r) => String(r.store_id)))];
  const { data: shippingRows } = await admin
    .from('shipping_profiles')
    .select('*')
    .in('store_id', storeIds)
    .eq('is_default', true);

  const shippingMap = new Map<string, Record<string, unknown>>();
  for (const sp of shippingRows ?? []) shippingMap.set(String(sp.store_id), sp);

  const items: CartItemDTO[] = [];
  const storeItemsMap = new Map<string, { storeRow: Record<string, unknown>; items: CartItemDTO[] }>();

  for (const row of rawItems) {
    const prod = (row.products as Record<string, unknown>) ?? {};
    const variant = (row.product_variants as Record<string, unknown> | null) ?? null;
    const storeRow = (row.stores as Record<string, unknown>) ?? {};
    const quantity = Number(row.quantity ?? 1);
    const unavailableLine = findUnavailableCartItem([
      {
        products: prod && typeof prod === 'object' ? prod : null,
        stores: storeRow && typeof storeRow === 'object' ? storeRow : null,
      },
    ]);
    const wholesaleTiers = Array.isArray(prod.wholesale_tiers) ? (prod.wholesale_tiers as WholesaleTier[]) : [];

    const unitPriceCents = resolveUnitPriceCents({
      basePriceCents: Number(prod.price_cents ?? 0),
      variantPriceCents: variant ? Number(variant.price_cents ?? 0) : null,
      wholesaleTiers,
      quantity,
    });
    const lineTotalCents = unitPriceCents * quantity;
    const itemDto: CartItemDTO = {
      id: String(row.id),
      storeId: String(row.store_id),
      productId: String(row.product_id),
      variantId: (row.variant_id as string | null) ?? null,
      quantity,
      unitPriceCents,
      lineTotalCents,
      fulfillmentType: (prod.fulfillment_type as CartItemDTO['fulfillmentType']) ?? 'physical',
      serviceSlot: (row.service_slot as Record<string, unknown> | null) ?? null,
      unavailable: unavailableLine?.reason,
      product: {
        id: String(prod.id ?? row.product_id),
        slug: String(prod.slug ?? ''),
        title: String(prod.title ?? ''),
        images: Array.isArray(prod.images) ? (prod.images as string[]) : [],
        stockQty: Number(prod.stock_qty ?? 0),
        trackInventory: Boolean(prod.track_inventory ?? true),
      },
      variant: variant
        ? {
            id: String(variant.id),
            title: String(variant.title),
            stockQty: Number(variant.stock_qty ?? 0),
          }
        : null,
    };

    items.push(itemDto);
    const sid = String(row.store_id);
    const existing = storeItemsMap.get(sid);
    if (existing) existing.items.push(itemDto);
    else storeItemsMap.set(sid, { storeRow, items: [itemDto] });
  }

  const stores: CartStoreBreakdownDTO[] = [];
  let grandSubtotal = 0;
  let grandDiscount = 0;
  let grandShipping = 0;
  let grandTax = 0;
  let grandTotal = 0;

  for (const [storeId, group] of storeItemsMap.entries()) {
    const sp = shippingMap.get(storeId);
    const shippingProfile = sp
      ? {
          flatRateCents: Number(sp.flat_rate_cents ?? 0),
          freeShippingThresholdCents:
            sp.free_shipping_threshold_cents != null ? Number(sp.free_shipping_threshold_cents) : null,
          estimatedDays: String(sp.estimated_days ?? '3-5 business days'),
          taxRateBps: Number(sp.tax_rate_bps ?? 0),
        }
      : null;

    let discountRule = null;
    const requestedCode = discountCodesByStore[storeId]?.trim().toUpperCase();
    if (requestedCode) {
      const { data: d } = await admin
        .from('discounts')
        .select('*')
        .eq('store_id', storeId)
        .eq('code', requestedCode)
        .eq('is_active', true)
        .maybeSingle();
      if (d) {
        discountRule = {
          code: String(d.code),
          type: String(d.type) as 'percentage' | 'fixed',
          value: Number(d.value),
          minOrderCents: Number(d.min_order_cents ?? 0),
          maxUses: d.max_uses != null ? Number(d.max_uses) : null,
          usedCount: Number(d.used_count ?? 0),
          isActive: Boolean(d.is_active),
          expiresAt: (d.expires_at as string | null) ?? null,
        };
      }
    }

    const totals = calculateStoreCheckoutTotals({
      items: group.items.map((it) => ({
        basePriceCents: it.unitPriceCents,
        quantity: it.quantity,
        fulfillmentType: it.fulfillmentType,
      })),
      shippingProfile,
      discount: discountRule,
    });

    grandSubtotal += totals.subtotalCents;
    grandDiscount += totals.discountCents;
    grandShipping += totals.shippingCents;
    grandTax += totals.taxCents;
    grandTotal += totals.totalCents;

    stores.push({
      store: {
        id: storeId,
        slug: String(group.storeRow.slug ?? ''),
        name: String(group.storeRow.name ?? ''),
        logoUrl: (group.storeRow.logo_url as string | null) ?? null,
        currency: String(group.storeRow.currency ?? 'USD'),
      },
      shippingProfile,
      items: group.items,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      shippingCents: totals.shippingCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      discountCode: discountRule ? discountRule.code : null,
    });
  }

  return {
    id: cartId,
    items,
    stores,
    totals: {
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      subtotalCents: grandSubtotal,
      discountCents: grandDiscount,
      shippingCents: grandShipping,
      taxCents: grandTax,
      totalCents: grandTotal,
    },
  };
}

cartRoutes.get('/cart', async (c) => {
  const userId = c.get('userId');
  const guestToken = c.get('guestToken');
  if (!userId && !guestToken) {
    return jsonOk(c, await buildCartDTO(c.env, null));
  }
  const cart = await findActiveCart(c.env, userId, guestToken);
  return jsonOk(c, await buildCartDTO(c.env, cart?.id ?? null));
});

cartRoutes.post('/cart/items', cartWriteLimiter.middleware, async (c) => {
  const body = (await parseJsonBody(c, AddCartItemSchema as never)) as {
    productId: string;
    variantId?: string | null;
    quantity?: number;
    serviceSlot?: Record<string, unknown> | null;
    guestToken?: string;
  };
  const qty = body.quantity ?? 1;
  const userId = c.get('userId');
  const rawGuestToken = body.guestToken ?? c.get('guestToken');
  const guestToken = isValidCartGuestToken(rawGuestToken) ? rawGuestToken.trim() : null;
  if (!userId && !guestToken) {
    throw new ApiError(400, 'CART_IDENTITY_REQUIRED', 'Sign in or provide a valid X-Guest-Token');
  }

  const admin = createAdminClient(c.env);
  const { data: product } = await admin
    .from('products')
    .select('id, store_id, stock_qty, track_inventory, fulfillment_type, stores(status)')
    .eq('id', body.productId)
    .eq('status', 'active')
    .maybeSingle();

  if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found or inactive');
  const storeRel = unwrapJoinedRecord(product.stores);
  if (storeRel && storeRel.status !== 'active') {
    throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');
  }
  const targetSlotKey = serviceSlotKey(body.serviceSlot);
  if (product.fulfillment_type === 'service' && !targetSlotKey) {
    throw new ApiError(400, 'SERVICE_SLOT_REQUIRED', 'Please choose a service booking date and time slot');
  }

  let availableStock = Number(product.stock_qty ?? 0);
  if (body.variantId) {
    const { data: variant } = await admin
      .from('product_variants')
      .select('id, stock_qty')
      .eq('id', body.variantId)
      .eq('product_id', body.productId)
      .maybeSingle();
    if (!variant) throw new ApiError(404, 'VARIANT_NOT_FOUND', 'Variant not found');
    availableStock = Number(variant.stock_qty ?? 0);
  }

  if (Boolean(product.track_inventory) && availableStock < qty) {
    throw new ApiError(409, 'INSUFFICIENT_STOCK', `Only ${availableStock} units available`);
  }

  const cart = await getOrCreateActiveCart(c.env, userId, guestToken);

  let existingQ = admin
    .from('cart_items')
    .select('id, quantity, service_slot')
    .eq('cart_id', cart.id)
    .eq('product_id', body.productId);
  existingQ = body.variantId ? existingQ.eq('variant_id', body.variantId) : existingQ.is('variant_id', null);
  const { data: existingCandidates } = await existingQ;
  const totalExistingForSku = (existingCandidates ?? []).reduce(
    (sum, row) => sum + Number(row.quantity ?? 0),
    0
  );
  if (Boolean(product.track_inventory) && availableStock < totalExistingForSku + qty) {
    throw new ApiError(409, 'INSUFFICIENT_STOCK', `Only ${availableStock} units available`);
  }
  // A booked time is part of the line: match by canonical slot key so two
  // different times stay on separate lines regardless of JSON key ordering.
  const existing = (existingCandidates ?? []).find((row) => serviceSlotKey(row.service_slot) === targetSlotKey) ?? null;

  if (existing) {
    const nextQty = Number(existing.quantity ?? 0) + qty;
    await admin.from('cart_items').update({ quantity: nextQty }).eq('id', existing.id);
  } else {
    await admin.from('cart_items').insert({
      cart_id: cart.id,
      store_id: product.store_id,
      product_id: body.productId,
      variant_id: body.variantId ?? null,
      quantity: qty,
      service_slot: body.serviceSlot ?? null,
    });
  }

  return jsonOk(c, await buildCartDTO(c.env, cart.id), 201);
});

cartRoutes.patch('/cart/items/:itemId', cartWriteLimiter.middleware, async (c) => {
  const itemId = c.req.param('itemId');
  if (!isValidUuid(itemId)) {
    throw new ApiError(400, 'INVALID_CART_ITEM_ID', 'Invalid cart item ID');
  }
  const body = await parseJsonBody(c, UpdateCartItemSchema);
  const cart = await findActiveCart(c.env, c.get('userId'), c.get('guestToken'));
  if (!cart) throw new ApiError(404, 'CART_NOT_FOUND', 'Cart not found');

  const admin = createAdminClient(c.env);
  const { data: existingItem, error: itemErr } = await admin
    .from('cart_items')
    .select('id, product_id, variant_id, products(status, stock_qty, track_inventory), product_variants(stock_qty), stores(status)')
    .eq('id', itemId)
    .eq('cart_id', cart.id)
    .maybeSingle();

  if (itemErr) throw new ApiError(500, 'DB_ERROR', itemErr.message);
  if (!existingItem) throw new ApiError(404, 'CART_ITEM_NOT_FOUND', 'Cart item not found');

  if (body.quantity === 0) {
    await admin.from('cart_items').delete().eq('id', itemId).eq('cart_id', cart.id);
  } else {
    const product = unwrapJoinedRecord(existingItem.products);
    const variant = unwrapJoinedRecord(existingItem.product_variants);
    const store = unwrapJoinedRecord(existingItem.stores);
    if (!product || product.status !== 'active') {
      throw new ApiError(409, 'PRODUCT_UNAVAILABLE', 'Product is no longer available');
    }
    if (store && store.status !== 'active') {
      throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');
    }
    const availableStock = resolveAvailableStock(
      product.stock_qty,
      variant?.stock_qty,
      Boolean(existingItem.variant_id)
    );
    let siblingQ = admin
      .from('cart_items')
      .select('id, quantity')
      .eq('cart_id', cart.id)
      .eq('product_id', existingItem.product_id)
      .neq('id', itemId);
    siblingQ = existingItem.variant_id
      ? siblingQ.eq('variant_id', existingItem.variant_id)
      : siblingQ.is('variant_id', null);
    const { data: siblingRows } = await siblingQ;
    const siblingQty = (siblingRows ?? []).reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
    const stockCheck = checkInventoryLimit({
      trackInventory: Boolean(product.track_inventory),
      availableStock,
      requestedQty: siblingQty + body.quantity,
    });
    if (!stockCheck.ok) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', `Only ${stockCheck.availableStock} units available`);
    }
    await admin.from('cart_items').update({ quantity: body.quantity }).eq('id', itemId).eq('cart_id', cart.id);
  }

  return jsonOk(c, await buildCartDTO(c.env, cart.id));
});

cartRoutes.delete('/cart/items/:itemId', cartWriteLimiter.middleware, async (c) => {
  const itemId = c.req.param('itemId');
  if (!isValidUuid(itemId)) {
    throw new ApiError(400, 'INVALID_CART_ITEM_ID', 'Invalid cart item ID');
  }
  const cart = await findActiveCart(c.env, c.get('userId'), c.get('guestToken'));
  if (!cart) throw new ApiError(404, 'CART_NOT_FOUND', 'Cart not found');

  const admin = createAdminClient(c.env);
  await admin.from('cart_items').delete().eq('id', itemId).eq('cart_id', cart.id);
  return jsonOk(c, await buildCartDTO(c.env, cart.id));
});

cartRoutes.post('/cart/merge', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const body = await parseJsonBody(c, MergeGuestCartSchema);

  const guestCart = await findActiveCart(c.env, null, body.guestToken);
  const userCart = await getOrCreateActiveCart(c.env, userId, null);

  if (guestCart && guestCart.id !== userCart.id) {
    const admin = createAdminClient(c.env);
    const [{ data: guestItems }, { data: userItems }] = await Promise.all([
      admin
        .from('cart_items')
        .select('*, products(status, stock_qty, track_inventory), product_variants(stock_qty), stores(status)')
        .eq('cart_id', guestCart.id),
      admin.from('cart_items').select('id, product_id, variant_id, quantity, service_slot').eq('cart_id', userCart.id),
    ]);

    const currentUserItems = [...(userItems ?? [])];
    for (const gi of guestItems ?? []) {
      const product = unwrapJoinedRecord(gi.products);
      const variant = unwrapJoinedRecord(gi.product_variants);
      const store = unwrapJoinedRecord(gi.stores);
      if (!product || product.status !== 'active' || (store && store.status !== 'active')) {
        continue;
      }

      const trackInventory = Boolean(product.track_inventory);
      const availableStock = resolveAvailableStock(product.stock_qty, variant?.stock_qty, Boolean(gi.variant_id));
      const giSlotKey = serviceSlotKey(gi.service_slot);
      const match = currentUserItems.find(
        (ui) =>
          String(ui.product_id) === String(gi.product_id) &&
          (ui.variant_id ? String(ui.variant_id) : null) === (gi.variant_id ? String(gi.variant_id) : null) &&
          serviceSlotKey(ui.service_slot) === giSlotKey
      );

      if (match) {
        const nextQty = computeMergedCartQuantity({
          existingQty: Number(match.quantity ?? 0),
          incomingQty: Number(gi.quantity ?? 1),
          trackInventory,
          availableStock,
        });
        if (nextQty !== Number(match.quantity ?? 0)) {
          await admin.from('cart_items').update({ quantity: nextQty }).eq('id', match.id);
          match.quantity = nextQty;
        }
      } else {
        const insertQty = computeMergedCartQuantity({
          existingQty: 0,
          incomingQty: Number(gi.quantity ?? 1),
          trackInventory,
          availableStock,
        });
        if (insertQty > 0) {
          const { data: inserted } = await admin
            .from('cart_items')
            .insert({
              cart_id: userCart.id,
              store_id: gi.store_id,
              product_id: gi.product_id,
              variant_id: gi.variant_id ?? null,
              quantity: insertQty,
              service_slot: gi.service_slot ?? null,
            })
            .select('id, product_id, variant_id, quantity, service_slot')
            .maybeSingle();
          if (inserted) currentUserItems.push(inserted);
        }
      }
    }

    await admin.from('carts').update({ status: 'converted' }).eq('id', guestCart.id);
  }

  return jsonOk(c, await buildCartDTO(c.env, userCart.id));
});

const ValidateDiscountSchema = z.object({
  storeId: z.string().uuid(),
  code: z.string().trim().min(1).max(32),
  subtotalCents: z.number().int().nonnegative(),
});

cartRoutes.post('/discounts/validate', discountValidateLimiter.middleware, async (c) => {
  const body = await parseJsonBody(c, ValidateDiscountSchema);
  const code = body.code.trim().toUpperCase();
  const admin = createAdminClient(c.env);

  const { data: d } = await admin
    .from('discounts')
    .select('*')
    .eq('store_id', body.storeId)
    .eq('code', code)
    .eq('is_active', true)
    .maybeSingle();

  if (!d) throw new ApiError(404, 'DISCOUNT_NOT_FOUND', 'Promo code not found or inactive');

  const discountCents = calculateDiscountCents(body.subtotalCents, {
    code: String(d.code),
    type: String(d.type) as 'percentage' | 'fixed',
    value: Number(d.value),
    minOrderCents: Number(d.min_order_cents ?? 0),
    maxUses: d.max_uses != null ? Number(d.max_uses) : null,
    usedCount: Number(d.used_count ?? 0),
    isActive: Boolean(d.is_active),
    expiresAt: (d.expires_at as string | null) ?? null,
  });

  if (discountCents === 0) {
    throw new ApiError(400, 'DISCOUNT_INELIGIBLE', 'Order does not meet promo code requirements');
  }

  return jsonOk(c, { code: String(d.code), discountCents, type: d.type, value: d.value });
});
