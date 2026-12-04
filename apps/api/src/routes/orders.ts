import { Hono } from 'hono';
import { CreateQuoteRequestSchema, CreateReturnRequestSchema, PaginationQuerySchema } from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody, parseQuery } from '../lib/errors.js';
import { mapOrderRow } from '../lib/mappers.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import type { AppEnv } from '../lib/types.js';

export const ordersRoutes = new Hono<AppEnv>();

ordersRoutes.get('/orders', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const status = c.req.query('status');

  const admin = createAdminClient(c.env);
  let query = admin
    .from('orders')
    .select('*, stores(name, slug)', { count: 'exact' })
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
    const { data: itemRows } = await admin.from('order_items').select('*').in('order_id', orderIds);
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
  const admin = createAdminClient(c.env);

  const { data: order, error } = await admin
    .from('orders')
    .select('*, stores(name, slug, owner_id)')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');

  const store = order.stores as Record<string, unknown> | null;
  if (order.customer_id !== user.id && store?.owner_id !== user.id && user.role !== 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Access denied');
  }

  const [itemsRes, returnsRes] = await Promise.all([
    admin.from('order_items').select('*').eq('order_id', orderId),
    admin.from('order_returns').select('*').eq('order_id', orderId).order('created_at', { ascending: false }),
  ]);

  return jsonOk(c, {
    order: mapOrderRow(order, itemsRes.data ?? []),
    returns: returnsRes.data ?? [],
  });
});

ordersRoutes.post('/orders/:orderId/cancel', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const orderId = c.req.param('orderId');
  const admin = createAdminClient(c.env);

  const { data: order } = await admin
    .from('orders')
    .select('*, stores(name, slug)')
    .eq('id', orderId)
    .eq('customer_id', userId)
    .maybeSingle();

  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');
  if (!['pending', 'confirmed', 'processing'].includes(String(order.status))) {
    throw new ApiError(400, 'CANNOT_CANCEL', 'Shipped or completed orders cannot be cancelled directly');
  }

  // ATOMIC CANCEL + RESTOCK (migration 2001): status flip and inventory
  // restoration happen in one SQL transaction, so a cancelled order always
  // returns its tracked physical stock (and corrects sales_count).
  const { data: cancelledRow, error: cancelErr } = await admin.rpc('cancel_order_restock', {
    p_order_id: orderId,
    p_customer_id: userId,
  });
  if (cancelErr) {
    const msg = String(cancelErr.message ?? '');
    if (msg.includes('CANNOT_CANCEL')) {
      throw new ApiError(400, 'CANNOT_CANCEL', 'Shipped or completed orders cannot be cancelled directly');
    }
    throw new ApiError(500, 'DB_ERROR', msg || 'Failed to cancel order');
  }

  const { data: items } = await admin.from('order_items').select('*').eq('order_id', orderId);
  const updated = (cancelledRow ?? order) as Record<string, unknown>;
  return jsonOk(c, { order: mapOrderRow({ ...updated, stores: order.stores }, items ?? []) });
});

ordersRoutes.post('/orders/:orderId/returns', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const orderId = c.req.param('orderId');
  const body = await parseJsonBody(c, CreateReturnRequestSchema);
  const admin = createAdminClient(c.env);

  const { data: order } = await admin
    .from('orders')
    .select('*, stores(owner_id)')
    .eq('id', orderId)
    .eq('customer_id', userId)
    .maybeSingle();

  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');

  const refundCents = Math.min(Number(order.total_cents ?? 0), body.refundCents ?? Number(order.total_cents ?? 0));
  const { data: inserted, error } = await admin
    .from('order_returns')
    .insert({
      order_id: orderId,
      store_id: order.store_id,
      customer_id: userId,
      reason: body.reason,
      refund_cents: refundCents,
      status: 'requested',
    })
    .select('*')
    .single();

  if (error || !inserted) throw new ApiError(500, 'DB_ERROR', error?.message ?? 'Failed to create return');

  await admin.from('orders').update({ status: 'refund_requested' }).eq('id', orderId);

  const store = order.stores as Record<string, unknown> | null;
  if (store?.owner_id) {
    await admin.from('notifications').insert({
      user_id: store.owner_id,
      store_id: order.store_id,
      type: 'return_requested',
      title: `Return requested for ${String(order.order_number)}`,
      body: body.reason.slice(0, 140),
      link: `/seller?storeId=${order.store_id}&tab=orders`,
    });
  }

  return jsonOk(c, { returnRequest: inserted }, 201);
});

ordersRoutes.post('/quotes', async (c) => {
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

  const { data: store } = await admin.from('stores').select('id, owner_id').eq('id', body.storeId).maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');

  const { data: inserted, error } = await admin
    .from('quote_requests')
    .insert({
      store_id: body.storeId,
      product_id: body.productId ?? null,
      customer_id: c.get('userId'),
      customer_name: body.customerName,
      customer_email: body.customerEmail,
      quantity: body.quantity,
      target_price_cents: body.targetPriceCents ?? null,
      notes: body.notes ?? '',
    })
    .select('*')
    .single();

  if (error || !inserted) throw new ApiError(500, 'DB_ERROR', error?.message ?? 'Failed to submit quote');

  await admin.from('notifications').insert({
    user_id: store.owner_id,
    store_id: store.id,
    type: 'quote_request',
    title: `Wholesale quote request (${body.quantity} units)`,
    body: `From ${body.customerName} (${body.customerEmail})`,
    link: `/seller?storeId=${store.id}&tab=orders`,
  });

  return jsonOk(c, { quote: inserted }, 201);
});
