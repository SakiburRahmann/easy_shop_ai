import { Hono } from 'hono';
import {
  calculateStoreCheckoutTotals,
  ConvertQuoteToOrderSchema,
  CreateQuoteRequestSchema,
  CreateReturnRequestSchema,
  PaginationQuerySchema,
} from '@easyshop/shared';
import {
  isValidUuid,
  unwrapJoinedRecord,
  validateShippingAddressFields,
} from '../lib/cart-checkout-policy.js';
import {
  assertOrderBelongsToCustomer,
  scopeCheckoutIdempotencyKey,
} from '../lib/checkout-security.js';
import { ApiError, jsonOk, parseJsonBody, parseQuery } from '../lib/errors.js';
import { selectPhysicalRestockArgs } from '../lib/order-restock.js';
import { mapOrderRow } from '../lib/mappers.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { clampRefundCents, isValidOrderStatusFilter } from '../lib/orders-policy.js';
import {
  CANCELLABLE_ORDER_STATUSES,
  OPEN_RETURN_STATUSES,
  isCancellableOrderStatus,
  isReturnableOrder,
} from '@easyshop/shared';
import { requireAuth } from '../middleware/auth.js';
import { leadsLimiter } from '../middleware/limiters.js';
import type { AppEnv } from '../lib/types.js';

export const ordersRoutes = new Hono<AppEnv>();

ordersRoutes.get('/orders', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const status = c.req.query('status');
  if (status && !isValidOrderStatusFilter(status)) {
    throw new ApiError(400, 'INVALID_STATUS', 'Invalid order status filter');
  }

  const admin = createAdminClient(c.env);
  let query = admin
    .from('orders')
    .select('*, stores(name, slug, currency)', { count: 'exact' })
    .eq('customer_id', userId)
    .order('created_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data: orderRows, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const ordersList = orderRows ?? [];
  const orderIds = ordersList.map((o) => String(o.id));
  const itemsByOrder = new Map<string, Record<string, unknown>[]>();

  if (orderIds.length > 0) {
    const { data: itemRows } = await admin.from('order_items').select('*, products(images)').in('order_id', orderIds);
    for (const it of itemRows ?? []) {
      const list = itemsByOrder.get(String(it.order_id)) ?? [];
      list.push(it);
      itemsByOrder.set(String(it.order_id), list);
    }
  }

  return jsonOk(
    c,
    ordersList.map((o) => mapOrderRow(o, itemsByOrder.get(String(o.id)) ?? [])),
    200,
    buildPaginatedMeta(q.page, q.limit, count ?? ordersList.length)
  );
});

ordersRoutes.get('/orders/:orderId', requireAuth, async (c) => {
  const user = c.get('user')!;
  const orderId = c.req.param('orderId');
  if (!isValidUuid(orderId)) throw new ApiError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
  const admin = createAdminClient(c.env);

  const { data: order, error } = await admin
    .from('orders')
    .select('*, stores(name, slug, owner_id, currency)')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');

  const store = order.stores as Record<string, unknown> | null;
  if (order.customer_id !== user.id && store?.owner_id !== user.id && user.role !== 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Access denied');
  }

  const [itemsRes, returnsRes, statusRes] = await Promise.all([
    admin.from('order_items').select('*, products(images)').eq('order_id', orderId),
    admin.from('order_returns').select('*').eq('order_id', orderId).order('created_at', { ascending: false }),
    admin
      .from('order_status_events')
      .select('id, from_status, to_status, note, created_at')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })
      .limit(50)
      .then(
        (r) => r,
        () => ({ data: null, error: null })
      ),
  ]);

  const statusHistory = (statusRes.data ?? []).map((e) => ({
    id: String(e.id),
    fromStatus: e.from_status ?? null,
    toStatus: String(e.to_status),
    note: String(e.note ?? ''),
    createdAt: String(e.created_at),
  }));

  return jsonOk(c, {
    order: mapOrderRow(order, itemsRes.data ?? []),
    returns: returnsRes.data ?? [],
    statusHistory,
  });
});

ordersRoutes.post('/orders/:orderId/cancel', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const orderId = c.req.param('orderId');
  if (!isValidUuid(orderId)) throw new ApiError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
  const admin = createAdminClient(c.env);

  const { data: order } = await admin
    .from('orders')
    .select('*, stores(name, slug, owner_id, currency)')
    .eq('id', orderId)
    .eq('customer_id', userId)
    .maybeSingle();

  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');
  if (!isCancellableOrderStatus(order.status)) {
    throw new ApiError(400, 'CANNOT_CANCEL', 'Shipped or completed orders cannot be cancelled directly');
  }

  // The status guard runs inside the update, so two simultaneous cancels cannot
  // both return the reserved stock.
  const updates: Record<string, unknown> = { status: 'cancelled' };
  if (order.payment_status === 'paid') updates.payment_status = 'refunded';

  const { data: updated, error } = await admin
    .from('orders')
    .update(updates)
    .eq('id', orderId)
    .eq('customer_id', userId)
    .in('status', [...CANCELLABLE_ORDER_STATUSES])
    .select('*, stores(name, slug, owner_id, currency)')
    .maybeSingle();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!updated) throw new ApiError(409, 'CANNOT_CANCEL', 'This order can no longer be cancelled');

  // Give the reserved stock and the promo-code usage back to the store.
  const { data: items } = await admin.from('order_items').select('*, products(images)').eq('order_id', orderId);
  for (const rpcArgs of selectPhysicalRestockArgs(items)) {
    try {
      await admin.rpc('restore_stock_atomic', rpcArgs);
    } catch {
      // The cancellation stands; the store can correct the count from its dashboard.
    }
  }
  if (order.discount_code) {
    const { data: discount } = await admin
      .from('discounts')
      .select('id, used_count')
      .eq('store_id', order.store_id)
      .eq('code', order.discount_code)
      .maybeSingle();
    if (discount) {
      await admin
        .from('discounts')
        .update({ used_count: Math.max(0, Number(discount.used_count ?? 0) - 1) })
        .eq('id', discount.id);
    }
  }

  const store = order.stores as Record<string, unknown> | null;
  if (store?.owner_id) {
    await admin
      .from('notifications')
      .insert({
        user_id: store.owner_id,
        store_id: order.store_id,
        type: 'order_cancelled',
        title: `Order ${String(order.order_number)} cancelled`,
        body: 'The customer cancelled this order. The reserved stock was returned to your inventory.',
        link: `/seller?storeId=${order.store_id}&tab=orders`,
      })
      .then(
        () => undefined,
        () => undefined
      );
  }

  return jsonOk(c, { order: mapOrderRow(updated, items ?? []) });
});

ordersRoutes.post('/orders/:orderId/returns', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const orderId = c.req.param('orderId');
  if (!isValidUuid(orderId)) throw new ApiError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
  const body = await parseJsonBody(c, CreateReturnRequestSchema);
  const admin = createAdminClient(c.env);

  const { data: order } = await admin
    .from('orders')
    .select('*, stores(owner_id)')
    .eq('id', orderId)
    .eq('customer_id', userId)
    .maybeSingle();

  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');

  const [{ data: orderItems }, { count: openReturns, error: countError }] = await Promise.all([
    admin.from('order_items').select('fulfillment_type').eq('order_id', orderId),
    admin
      .from('order_returns')
      .select('id', { count: 'exact', head: true })
      .eq('order_id', orderId)
      .in('status', [...OPEN_RETURN_STATUSES]),
  ]);

  if (countError) throw new ApiError(500, 'DB_ERROR', countError.message);
  if ((openReturns ?? 0) > 0) {
    throw new ApiError(409, 'RETURN_ALREADY_REQUESTED', 'A return request for this order is already open');
  }

  const hasPhysicalItems =
    !orderItems ||
    orderItems.length === 0 ||
    orderItems.some((item) => String(item.fulfillment_type ?? 'physical') === 'physical');
  const eligibility = isReturnableOrder(order.status, {
    hasPhysicalItems,
    paymentStatus: order.payment_status,
  });
  if (!eligibility.ok) {
    throw new ApiError(409, eligibility.code, eligibility.message);
  }

  const refundCents = clampRefundCents(order.total_cents, body.refundCents);
  if (refundCents === null) {
    throw new ApiError(400, 'INVALID_REFUND_AMOUNT', 'Order total is zero or refund amount is invalid');
  }

  // Optimistic transition lock prevents concurrent return submissions for the same order.
  const previousStatus = String(order.status);
  const { data: lockedOrder, error: lockErr } = await admin
    .from('orders')
    .update({ status: 'refund_requested' })
    .eq('id', orderId)
    .eq('customer_id', userId)
    .eq('status', previousStatus)
    .select('id')
    .maybeSingle();

  if (lockErr) throw new ApiError(500, 'DB_ERROR', lockErr.message);
  if (!lockedOrder) {
    throw new ApiError(409, 'RETURN_ALREADY_REQUESTED', 'A return request for this order is already open');
  }

  const { data: inserted, error } = await admin
    .from('order_returns')
    .insert({
      order_id: orderId,
      store_id: order.store_id,
      customer_id: userId,
      reason: body.reason.trim(),
      refund_cents: refundCents,
      status: 'requested',
      previous_order_status: previousStatus,
    })
    .select('*')
    .single();

  if (error || !inserted) {
    await admin.from('orders').update({ status: previousStatus }).eq('id', orderId).eq('status', 'refund_requested');
    throw new ApiError(500, 'DB_ERROR', error?.message ?? 'Failed to create return');
  }

  const store = order.stores as Record<string, unknown> | null;
  if (store?.owner_id) {
    await admin
      .from('notifications')
      .insert({
        user_id: store.owner_id,
        store_id: order.store_id,
        type: 'return_requested',
        title: `Return requested for ${String(order.order_number)}`,
        body: body.reason.trim().slice(0, 140),
        link: `/seller?storeId=${order.store_id}&tab=orders`,
      })
      .then(
        () => undefined,
        () => undefined
      );
  }

  return jsonOk(c, { returnRequest: inserted }, 201);
});

ordersRoutes.get('/quotes', requireAuth, async (c) => {
  // Customer-owned quote list. quote_requests ships RLS-deny for anon/user
  // reads (owner P0 discipline), so the admin client + explicit customer_id
  // filter is the least-privilege pattern — same scoping as GET /orders.
  // Guests (customer_id null) submitted quotes by email only and never had a
  // signed-in surface; they intentionally do not appear here.
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('quote_requests')
    .select('*, products(title, slug), stores(name, slug, currency)')
    .eq('customer_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

ordersRoutes.post('/quotes', leadsLimiter.middleware, async (c) => {
  const body = (await parseJsonBody(c, CreateQuoteRequestSchema as never)) as {
    storeId: string;
    productId?: string;
    customerName: string;
    customerEmail: string;
    quantity: number;
    targetPriceCents?: number;
    notes?: string;
  };
  const admin = createAdminClient(c.env);

  const { data: store } = await admin.from('stores').select('id, owner_id, status').eq('id', body.storeId).maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  if (store.status !== 'active') throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');

  if (body.productId) {
    const { data: prod } = await admin
      .from('products')
      .select('id, status')
      .eq('id', body.productId)
      .eq('store_id', body.storeId)
      .maybeSingle();
    if (!prod || prod.status !== 'active') {
      throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found in this store');
    }
  }

  const { data: inserted, error } = await admin
    .from('quote_requests')
    .insert({
      store_id: body.storeId,
      product_id: body.productId ?? null,
      customer_id: c.get('userId'),
      customer_name: body.customerName.trim(),
      customer_email: body.customerEmail.trim().toLowerCase(),
      quantity: body.quantity,
      target_price_cents: body.targetPriceCents ?? null,
      notes: (body.notes ?? '').trim(),
    })
    .select('*')
    .single();

  if (error || !inserted) throw new ApiError(500, 'DB_ERROR', error?.message ?? 'Failed to submit quote');

  await admin
    .from('notifications')
    .insert({
      user_id: store.owner_id,
      store_id: store.id,
      type: 'quote_request',
      title: `Wholesale quote request (${body.quantity} units)`,
      body: `From ${body.customerName.trim()} (${body.customerEmail.trim().toLowerCase()})`,
      link: `/seller?storeId=${store.id}&tab=orders`,
    })
    .then(
      () => undefined,
      () => undefined
    );

  return jsonOk(c, { quote: inserted }, 201);
});

// Buyer-accept closure for the B2B quote loop (#440). The owner's customer
// surface (#422) made quotes readable; `accepted` stayed unreachable —
// sellers could concede a target price but the buyer had no action to take
// on it. Only a `quoted` quote carrying a positive quoted unit price has
// terms to accept; the guard is enforced atomically inside the UPDATE
// (.eq('status', 'quoted')) so a state change racing the click cannot
// overwrite a declined or already-accepted quote — the DB row decides.
ordersRoutes.post('/quotes/:quoteId/accept', requireAuth, async (c) => {
  const quoteId = c.req.param('quoteId');
  if (!isValidUuid(quoteId)) {
    throw new ApiError(400, 'INVALID_ID', 'Invalid quote ID');
  }
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);

  const { data: quote, error } = await admin
    .from('quote_requests')
    .select('id, store_id, customer_id, quantity, quoted_unit_cents, status')
    .eq('id', quoteId)
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  // 404 without an existence leak when the quote is not the caller's own.
  if (!quote || quote.customer_id !== userId) {
    throw new ApiError(404, 'QUOTE_NOT_FOUND', 'Quote request not found');
  }
  if (quote.status === 'accepted') {
    throw new ApiError(409, 'QUOTE_ALREADY_ACCEPTED', 'This quote was already accepted');
  }
  if (quote.status !== 'quoted' || !quote.quoted_unit_cents || quote.quoted_unit_cents <= 0) {
    throw new ApiError(409, 'QUOTE_NOT_OPEN', 'This quote has no seller offer to accept yet');
  }

  const { data: updated, error: updateError } = await admin
    .from('quote_requests')
    .update({ status: 'accepted' })
    .eq('id', quoteId)
    .eq('customer_id', userId)
    .eq('status', 'quoted')
    .select('id, store_id, quantity, quoted_unit_cents, status')
    .maybeSingle();
  if (updateError) throw new ApiError(500, 'DB_ERROR', updateError.message);
  if (!updated) {
    throw new ApiError(409, 'QUOTE_NOT_OPEN', 'This quote is no longer open for acceptance');
  }

  // The seller learns about the acceptance the same way quote submissions
  // reach them: a notification to the store owner. Fire-and-forget — the
  // accept must not fail because the inbox write did.
  const { data: store } = await admin
    .from('stores')
    .select('id, owner_id')
    .eq('id', updated.store_id)
    .maybeSingle();
  if (store?.owner_id) {
    await admin
      .from('notifications')
      .insert({
        user_id: store.owner_id,
        store_id: store.id,
        type: 'quote_accepted',
        title: `Buyer accepted your quote (${updated.quantity} units)`,
        body: `Quoted at ${((Number(updated.quoted_unit_cents) || 0) / 100).toFixed(2)}/unit — review it in the seller Quotes tab.`,
        link: `/seller?storeId=${store.id}&tab=orders`,
      })
      .then(
        () => undefined,
        () => undefined
      );
  }

  return jsonOk(c, { quote: updated });
});

// Quote → order conversion: the final link of the B2B loop. An accepted quote
// used to be a dead end — the buyer committed to the seller's price but only
// a human handshake could turn it into a real order. This endpoint creates
// that order AT the quoted unit price through the same atomic RPC the normal
// checkout uses, so stock reservation, totals and idempotency behave
// identically. The guard discipline matches the accept route: the
// accepted → converted transition happens atomically inside the UPDATE, and
// a failed order creation restores the quote to `accepted` so the buyer can
// retry when stock returns — the DB row always decides.
ordersRoutes.post('/quotes/:quoteId/order', requireAuth, async (c) => {
  const quoteId = c.req.param('quoteId');
  if (!isValidUuid(quoteId)) {
    throw new ApiError(400, 'INVALID_ID', 'Invalid quote ID');
  }
  const userId = c.get('userId')!;
  const body = (await parseJsonBody(c, ConvertQuoteToOrderSchema as never)) as {
    idempotencyKey: string;
    paymentMethod: 'cod' | 'simulated_card';
    shippingAddress?: Record<string, unknown>;
  };
  const admin = createAdminClient(c.env);

  const { data: quote, error } = await admin
    .from('quote_requests')
    .select(
      'id, store_id, customer_id, quantity, quoted_unit_cents, status, product_id, products(title, fulfillment_type, status, digital_file_url), stores(id, name, slug, owner_id, status)'
    )
    .eq('id', quoteId)
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  // 404 without an existence leak when the quote is not the caller's own.
  if (!quote || quote.customer_id !== userId) {
    throw new ApiError(404, 'QUOTE_NOT_FOUND', 'Quote request not found');
  }
  if (quote.status === 'converted') {
    throw new ApiError(409, 'QUOTE_ALREADY_CONVERTED', 'This quote was already converted into an order');
  }
  if (quote.status !== 'accepted') {
    throw new ApiError(409, 'QUOTE_NOT_CONVERTIBLE', 'Only an accepted quote can be converted into an order');
  }
  const quotedUnitCents = Number(quote.quoted_unit_cents ?? 0);
  const quantity = Number(quote.quantity ?? 0);
  if (!quote.product_id || quotedUnitCents <= 0 || quantity <= 0) {
    // A quote without a product, a positive quantity or a positive quoted
    // price has nothing to order — no fabricated line items.
    throw new ApiError(409, 'QUOTE_NOT_CONVERTIBLE', 'This quote has no orderable terms');
  }
  const product = unwrapJoinedRecord(quote.products);
  if (!product || String(product.status ?? 'active') !== 'active') {
    throw new ApiError(409, 'QUOTE_PRODUCT_UNAVAILABLE', 'The quoted product is no longer available');
  }
  const store = unwrapJoinedRecord(quote.stores);
  if (!store || String(store.status ?? 'active') !== 'active') {
    throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');
  }
  // Missing fulfillment_type means physical — the same convention checkout
  // applies when the column is absent on the wire.
  const fulfillmentType =
    product.fulfillment_type === 'digital' || product.fulfillment_type === 'service'
      ? (product.fulfillment_type as 'digital' | 'service')
      : 'physical';
  if (fulfillmentType === 'physical') {
    const addrError = validateShippingAddressFields(body.shippingAddress);
    if (addrError) {
      throw new ApiError(400, 'INVALID_SHIPPING_ADDRESS', addrError);
    }
  }

  // Totals reuse the checkout math with the QUOTED price as the unit price:
  // no wholesale tiers are passed, so the quoted number cannot be silently
  // re-discounted. Shipping and tax come from the store's default shipping
  // profile exactly like a cart checkout.
  const { data: sp } = await admin
    .from('shipping_profiles')
    .select('*')
    .eq('store_id', String(quote.store_id))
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
  const totals = calculateStoreCheckoutTotals({
    items: [{ basePriceCents: quotedUnitCents, quantity, fulfillmentType }],
    shippingProfile,
  });

  const orderPayload = {
    store_id: String(quote.store_id),
    customer_id: userId,
    idempotency_key: scopeCheckoutIdempotencyKey(userId, body.idempotencyKey),
    status: 'confirmed',
    payment_method: body.paymentMethod,
    payment_status: body.paymentMethod === 'simulated_card' ? 'paid' : 'pending',
    subtotal_cents: totals.subtotalCents,
    discount_cents: totals.discountCents,
    shipping_cents: totals.shippingCents,
    tax_cents: totals.taxCents,
    total_cents: totals.totalCents,
    discount_code: null,
    discount_id: null,
    shipping_address: fulfillmentType === 'physical' ? body.shippingAddress ?? null : null,
    notes: `Converted from quote request ${quoteId}`,
  };
  const itemPayloads = [
    {
      product_id: String(quote.product_id),
      variant_id: null,
      title: String(product.title ?? 'Quoted item'),
      variant_title: null,
      fulfillment_type: fulfillmentType,
      quantity,
      unit_price_cents: quotedUnitCents,
      line_total_cents: quotedUnitCents * quantity,
      digital_download_url:
        fulfillmentType === 'digital' ? ((product.digital_file_url as string | null) ?? null) : null,
      service_slot: null,
    },
  ];

  // Flip first, create second. If the order write fails below, the restore
  // puts the quote back to `accepted` (guarded so only OUR flip is undone).
  const { data: flipped, error: flipError } = await admin
    .from('quote_requests')
    .update({ status: 'converted' })
    .eq('id', quoteId)
    .eq('customer_id', userId)
    .eq('status', 'accepted')
    .select('id, status')
    .maybeSingle();
  if (flipError) throw new ApiError(500, 'DB_ERROR', flipError.message);
  if (!flipped) {
    throw new ApiError(409, 'QUOTE_ALREADY_CONVERTED', 'This quote is no longer convertible');
  }

  const { data: rpcResult, error: rpcErr } = await admin.rpc('create_store_order_atomic', {
    p_order: orderPayload,
    p_items: itemPayloads,
  });
  if (rpcErr) {
    // Compensation: the conversion must not strand the quote in `converted`
    // without an order behind it. Restore, then surface the real failure.
    await admin
      .from('quote_requests')
      .update({ status: 'accepted' })
      .eq('id', quoteId)
      .eq('customer_id', userId)
      .eq('status', 'converted')
      .then(
        () => undefined,
        () => undefined
      );
    const msg = String(rpcErr.message ?? '');
    if (msg.includes('INSUFFICIENT_STOCK')) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', msg);
    }
    if (msg.includes('IDEMPOTENCY_CONFLICT')) {
      throw new ApiError(
        409,
        'IDEMPOTENCY_CONFLICT',
        'This conversion request key conflicts with another order. Please retry with a fresh key.'
      );
    }
    throw new ApiError(500, 'DB_ERROR', msg || 'Failed to create the order from this quote');
  }
  const result = (rpcResult ?? {}) as {
    replayed?: boolean;
    order?: Record<string, unknown>;
    items?: Record<string, unknown>[];
  };
  if (!result.order) {
    await admin
      .from('quote_requests')
      .update({ status: 'accepted' })
      .eq('id', quoteId)
      .eq('customer_id', userId)
      .eq('status', 'converted')
      .then(
        () => undefined,
        () => undefined
      );
    throw new ApiError(500, 'DB_ERROR', 'Order creation returned no order');
  }
  assertOrderBelongsToCustomer(result.order, userId);

  const mappedOrder = mapOrderRow(
    { ...result.order, stores: { name: String(store.name ?? ''), slug: String(store.slug ?? '') } },
    result.items ?? []
  );
  return jsonOk(
    c,
    {
      order: mappedOrder,
      quote: { id: String(flipped.id), status: String(flipped.status) },
    },
    201
  );
});
