/**
 * Cart endpoints — guest continuity + authenticated merge per PRD §3.1/§3.4.
 *
 * Guest carts are keyed by a client-generated UUID sent in the `X-Cart-Session`
 * header; authenticated users get a persistent cart keyed by user id. Prices,
 * stock and service-slot validity are ALWAYS resolved server-side from the live
 * catalog — the client never sends totals (PRD §5.4).
 *
 *   GET    /cart               — current cart view grouped by store
 *   POST   /cart/items         — add item (auth optional)
 *   PATCH  /cart/items/:id     — set quantity (0 removes)
 *   DELETE /cart/items/:id     — remove line
 *   DELETE /cart               — clear cart
 *   POST   /cart/merge         — merge guest session cart into user cart (auth)
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env, Variables } from '../types';
import { ok, notFound, unprocessable, badRequest } from '../lib/http';
import {
  getBody, reader, writer, firstImage,
} from './helpers';
import {
  addToCartSchema, updateCartItemSchema, cartSessionSchema,
} from '../contracts/requests';
import type { CartView, CartLine, CartGroup } from '../contracts/api-models';
import { requireAuth, attachUser } from '../lib/auth';

export const cartRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface CartRow {
  id: string;
  user_id: string | null;
  guest_token: string | null;
  status: string;
}

interface CartItemRow {
  id: string;
  cart_id: string;
  product_id: string;
  variant_id: string | null;
  store_id: string;
  quantity: number;
  service_slot: string | null;
}

interface ProductLite {
  id: string;
  slug: string;
  title: string;
  images: string[] | null;
  price_cents: number;
  fulfillment_type: string;
  stock_qty: number | null;
  track_inventory: boolean | null;
  store_id: string;
  service_slots: Array<{ date: string; startTime: string; endTime?: string; available: boolean }> | null;
}

interface VariantLite { id: string; title: string; price_cents: number | null; stock_qty: number }

/** Resolve (or create) the caller's active cart. */
async function resolveCart(
  c: Context,
  opts: { create: boolean },
): Promise<CartRow | null> {
  const db = writer(c.env);
  const user = c.var.user;
  if (user) {
    const { data } = await db.select<CartRow[]>('carts', {
      params: { user_id: `eq.${user.id}`, status: 'eq.active', select: '*', limit: '1' },
    });
    if (data?.length) return data[0] ?? null;
    if (!opts.create) return null;
    const { data: created } = await db.insert<CartRow[]>('carts', { user_id: user.id, status: 'active' });
    return created?.[0] ?? null;
  }
  const sessionId = c.req.header('X-Cart-Session');
  if (!sessionId) {
    if (!opts.create) return null;
    throw badRequest('Guest carts require the X-Cart-Session header (client-generated UUID)');
  }
  const parsed = cartSessionSchema.safeParse(sessionId);
  if (!parsed.success) throw badRequest('X-Cart-Session must be a UUID');
  const { data } = await db.select<CartRow[]>('carts', {
    params: { guest_token: `eq.${sessionId}`, user_id: 'is.null', status: 'eq.active', select: '*', limit: '1' },
  });
  if (data?.length) return data[0] ?? null;
  if (!opts.create) return null;
  const { data: created } = await db.insert<CartRow[]>('carts', { guest_token: sessionId, status: 'active' });
  return created?.[0] ?? null;
}

/** Load line items enriched with live catalog facts (two-step fetch + merge). */
async function loadCartView(c: { env: Env }, cart: CartRow): Promise<CartView> {
  const rd = writer(c.env);
  const { data: items } = await rd.select<CartItemRow[]>('cart_items', {
    params: { cart_id: `eq.${cart.id}`, select: '*', order: 'created_at.asc', limit: '200' },
  });
  const rows = items ?? [];
  if (rows.length === 0) {
    return { items: [], groups: [], subtotalCents: 0, totalQuantity: 0 };
  }

  const productIds = [...new Set(rows.map((r) => r.product_id))];
  const { data: products } = await rd.select<ProductLite[]>('products', {
    params: {
      id: `in.(${productIds.join(',')})`,
      select: 'id,slug,title,images,price_cents,fulfillment_type,stock_qty,track_inventory,store_id',
      limit: String(productIds.length),
    },
  });
  const variantIds = rows.map((r) => r.variant_id).filter((v): v is string => Boolean(v));
  const variants = new Map<string, VariantLite>();
  if (variantIds.length > 0) {
    const { data: variantRows } = await rd.select<VariantLite[]>('product_variants', {
      params: {
        id: `in.(${variantIds.join(',')})`,
        select: 'id,title,price_cents,stock_qty',
        limit: String(variantIds.length),
      },
    });
    for (const v of variantRows ?? []) variants.set(v.id, v);
  }
  const storeIds = [...new Set(rows.map((r) => r.store_id))];
  const { data: storeRows } = await rd.select<{ id: string; slug: string; name: string; currency: string }[]>('stores', {
    params: {
      id: `in.(${storeIds.join(',')})`,
      select: 'id,slug,name,currency',
      limit: String(storeIds.length),
    },
  });
  const productMap = new Map((products ?? []).map((p) => [p.id, p]));
  const storeMap = new Map((storeRows ?? []).map((s) => [s.id, s]));

  const lines: CartLine[] = [];
  for (const item of rows) {
    const product = productMap.get(item.product_id);
    if (!product) continue; // product deleted — drop from view; cleaned up at checkout
    const variant = item.variant_id ? variants.get(item.variant_id) : undefined;
    const unit = variant?.price_cents ?? product.price_cents;
    const line: CartLine = {
      id: item.id,
      productId: product.id,
      productSlug: product.slug,
      title: product.title,
      image: firstImage(product.images),
      variantId: item.variant_id,
      variantTitle: variant?.title ?? null,
      unitPriceCents: unit,
      quantity: item.quantity,
      lineTotalCents: unit * item.quantity,
      listingType: product.fulfillment_type === 'digital' || product.fulfillment_type === 'service'
        ? product.fulfillment_type
        : 'physical',
      serviceSlot: item.service_slot,
      stockQty: variant ? variant.stock_qty : product.stock_qty,
      storeId: item.store_id,
      storeName: storeMap.get(item.store_id)?.name ?? '',
      storeSlug: storeMap.get(item.store_id)?.slug ?? '',
    };
    lines.push(line);
  }

  // Group by store with shipping estimates from default shipping profiles.
  const groupMap = new Map<string, CartGroup>();
  for (const line of lines) {
    let group = groupMap.get(line.storeId);
    if (!group) {
      const store = storeMap.get(line.storeId);
      group = {
        storeId: line.storeId,
        storeSlug: store?.slug ?? '',
        storeName: store?.name ?? '',
        lines: [],
        subtotalCents: 0,
        estimatedShippingCents: null,
        freeShippingThresholdCents: null,
        currency: 'USD',
      };
      groupMap.set(line.storeId, group);
    }
    group.lines.push(line);
    group.subtotalCents += line.lineTotalCents;
  }
  const groups = [...groupMap.values()];
  if (groups.length > 0) {
    const { data: profiles } = await rd.select<{
      store_id: string; flat_rate_cents: number | null;
      free_shipping_threshold_cents: number | null; local_pickup_enabled: boolean | null;
    }[]>('shipping_profiles', {
      params: {
        store_id: `in.(${groups.map((g) => g.storeId).join(',')})`,
        select: 'store_id,flat_rate_cents,free_shipping_threshold_cents,local_pickup_enabled',
        limit: String(groups.length * 3),
      },
    });
    const defaultProfile = new Map((profiles ?? []).map((p) => [p.store_id, p]));
    for (const g of groups) {
      const p = defaultProfile.get(g.storeId);
      if (!p) continue;
      g.freeShippingThresholdCents = p.free_shipping_threshold_cents;
      if (p.flat_rate_cents === null) continue;
      g.estimatedShippingCents =
        p.free_shipping_threshold_cents !== null && g.subtotalCents >= p.free_shipping_threshold_cents
          ? 0
          : p.flat_rate_cents;
    }
  }

  return {
    items: lines,
    groups,
    subtotalCents: lines.reduce((s, l) => s + l.lineTotalCents, 0),
    totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
  };
}

/* ------------------------------------------------------------------ */
/* GET /cart                                                           */
/* ------------------------------------------------------------------ */
cartRoutes.get('/', attachUser, async (c) => {
  const cart = await resolveCart(c, { create: false });
  if (!cart) {
    return ok(c, { items: [], groups: [], subtotalCents: 0, totalQuantity: 0 } satisfies CartView);
  }
  return ok(c, await loadCartView(c, cart));
});

/* ------------------------------------------------------------------ */
/* POST /cart/items                                                    */
/* ------------------------------------------------------------------ */
cartRoutes.post('/items', attachUser, async (c) => {
  const input = await getBody(c, addToCartSchema);
  const cart = await resolveCart(c, { create: true });
  if (!cart) throw badRequest('Cart could not be resolved');
  const db = writer(c.env);

  const { data: productRows } = await db.select<ProductLite[]>('products', {
    params: {
      id: `eq.${input.productId}`, status: 'eq.active',
      select: 'id,slug,title,images,price_cents,fulfillment_type,stock_qty,track_inventory,store_id,service_slots',
      limit: '1',
    },
  });
  const product = productRows?.[0];
  if (!product) throw notFound('Product not found or no longer available');

  // Variant must belong to the product.
  let variant: VariantLite | undefined;
  if (input.variantId) {
    const { data: variantRows } = await db.select<VariantLite[]>('product_variants', {
      params: { id: `eq.${input.variantId}`, product_id: `eq.${product.id}`, select: 'id,title,price_cents,stock_qty', limit: '1' },
    });
    variant = variantRows?.[0];
    if (!variant) throw badRequest('Selected variant does not belong to this product');
  }

  // Server-side availability checks (PRD §5.4).
  const listing = product.fulfillment_type;
  if (listing === 'service') {
    if (!input.serviceSlot) throw badRequest('Bookable services require a serviceSlot ("date|startTime")');
    const slotOk = (product.service_slots ?? []).some(
      (s) => s.available !== false && `${s.date}|${s.startTime}` === input.serviceSlot,
    );
    if (!slotOk) throw unprocessable('Selected time slot is not available for this service');
  }
  if (listing !== 'service' && product.track_inventory !== false) {
    const available = variant ? variant.stock_qty : product.stock_qty ?? 0;
    if (available < input.quantity) {
      throw unprocessable(`Only ${available} left in stock`, { available });
    }
  }

  // Merge identical lines (same product + variant + slot) instead of duplicating.
  const { data: existing } = await db.select<CartItemRow[]>('cart_items', {
    params: {
      cart_id: `eq.${cart.id}`,
      product_id: `eq.${product.id}`,
      variant_id: input.variantId ? `eq.${input.variantId}` : 'is.null',
      service_slot: input.serviceSlot ? `eq."${input.serviceSlot.replace(/"/g, '')}"` : 'is.null',
      select: '*', limit: '1',
    },
  });
  if (existing?.length) {
    const row = existing[0];
    if (!row) return ok(c, await loadCartView(c, cart));
    const nextQty = row.quantity + input.quantity;
    if (listing !== 'service' && product.track_inventory !== false) {
      const available = variant ? variant.stock_qty : product.stock_qty ?? 0;
      if (nextQty > available) throw unprocessable(`Only ${available} left in stock`, { available });
    }
    await db.update('cart_items', { quantity: nextQty }, { params: { id: `eq.${row.id}` } });
    return ok(c, await loadCartView(c, cart), 200);
  }

  await db.insert('cart_items', {
    cart_id: cart.id,
    product_id: product.id,
    variant_id: input.variantId ?? null,
    store_id: product.store_id,
    quantity: input.quantity,
    service_slot: input.serviceSlot ?? null,
  });
  return ok(c, await loadCartView(c, cart), 201);
});

/* ------------------------------------------------------------------ */
/* PATCH/DELETE cart line                                              */
/* ------------------------------------------------------------------ */
cartRoutes.patch('/items/:id', attachUser, async (c) => {
  const input = await getBody(c, updateCartItemSchema);
  const cart = await resolveCart(c, { create: false });
  if (!cart) throw notFound('Cart is empty');
  const db = writer(c.env);
  const itemId = c.req.param('id');

  const { data: items } = await db.select<CartItemRow[]>('cart_items', {
    params: { id: `eq.${itemId}`, cart_id: `eq.${cart.id}`, select: '*', limit: '1' },
  });
  const item = items?.[0];
  if (!item) throw notFound('Cart item not found');

  if (input.quantity === 0) {
    await db.remove('cart_items', { params: { id: `eq.${itemId}` } });
    return ok(c, await loadCartView(c, cart));
  }
  // Stock re-check on quantity change.
  const { data: productRows } = await db.select<Pick<ProductLite, 'stock_qty' | 'track_inventory' | 'fulfillment_type'>[]>('products', {
    params: { id: `eq.${item.product_id}`, select: 'stock_qty,track_inventory,fulfillment_type', limit: '1' },
  });
  const product = productRows?.[0];
  if (product && product.fulfillment_type !== 'service' && product.track_inventory !== false
      && (product.stock_qty ?? 0) < input.quantity) {
    throw unprocessable(`Only ${product.stock_qty} left in stock`, { available: product.stock_qty });
  }
  const patch: Record<string, unknown> = { quantity: input.quantity };
  if (input.serviceSlot !== undefined) patch.service_slot = input.serviceSlot;
  await db.update('cart_items', patch, { params: { id: `eq.${itemId}` } });
  return ok(c, await loadCartView(c, cart));
});

cartRoutes.delete('/items/:id', attachUser, async (c) => {
  const cart = await resolveCart(c, { create: false });
  if (!cart) throw notFound('Cart is empty');
  await writer(c.env).remove('cart_items', {
    params: { id: `eq.${c.req.param('id')}`, cart_id: `eq.${cart.id}` },
  });
  return ok(c, await loadCartView(c, cart));
});

cartRoutes.delete('/', attachUser, async (c) => {
  const cart = await resolveCart(c, { create: false });
  if (cart) {
    await writer(c.env).remove('cart_items', { params: { cart_id: `eq.${cart.id}` } });
  }
  return ok(c, { items: [], groups: [], subtotalCents: 0, totalQuantity: 0 } satisfies CartView);
});

/* ------------------------------------------------------------------ */
/* POST /cart/merge — guest -> auth merge at sign-in                   */
/* ------------------------------------------------------------------ */
cartRoutes.post('/merge', requireAuth, async (c) => {
  const sessionId = c.req.header('X-Cart-Session');
  if (!sessionId) throw badRequest('X-Cart-Session header is required to merge a guest cart');
  const parsed = cartSessionSchema.safeParse(sessionId);
  if (!parsed.success) throw badRequest('X-Cart-Session must be a UUID');
  const db = writer(c.env);

  const { data: guestCarts } = await db.select<CartRow[]>('carts', {
    params: { guest_token: `eq.${sessionId}`, user_id: 'is.null', status: 'eq.active', select: '*', limit: '1' },
  });
  const guestCart = guestCarts?.[0];
  if (!guestCart) return ok(c, { merged: 0 });

  // User's active cart (create if missing).
  const { data: userCarts } = await db.select<CartRow[]>('carts', {
    params: { user_id: `eq.${c.var.user!.id}`, status: 'eq.active', select: '*', limit: '1' },
  });
  let userCart: CartRow | null = userCarts?.[0] ?? null;
  if (!userCart) {
    const { data: created } = await db.insert<CartRow[]>('carts', { user_id: c.var.user!.id, status: 'active' });
    userCart = created?.[0] ?? null;
  }

  const { data: guestItems } = await db.select<CartItemRow[]>('cart_items', {
    params: { cart_id: `eq.${guestCart.id}`, select: '*', order: 'created_at.asc', limit: '200' },
  });
  const { data: userItems } = await db.select<CartItemRow[]>('cart_items', {
    params: { cart_id: `eq.${userCart!.id}`, select: '*', limit: '200' },
  });
  const keyOf = (i: CartItemRow) => `${i.product_id}|${i.variant_id ?? ''}|${i.service_slot ?? ''}`;
  const userByKey = new Map((userItems ?? []).map((i) => [keyOf(i), i]));

  let merged = 0;
  for (const gi of guestItems ?? []) {
    const match = userByKey.get(keyOf(gi));
    if (match) {
      await db.update('cart_items', { quantity: match.quantity + gi.quantity }, {
        params: { id: `eq.${match.id}` },
      });
    } else {
      await db.insert('cart_items', {
        cart_id: userCart!.id,
        product_id: gi.product_id,
        variant_id: gi.variant_id,
        store_id: gi.store_id,
        quantity: gi.quantity,
        service_slot: gi.service_slot,
      });
    }
    merged += 1;
  }

  // Retire the guest cart ('merged' is not an allowed status; the DB check
  // constraint permits active | converted | abandoned).
  await db.update('carts', { status: 'abandoned' }, { params: { id: `eq.${guestCart.id}` } });
  await db.remove('cart_items', { params: { cart_id: `eq.${guestCart.id}` } });
  return ok(c, { merged });
});
