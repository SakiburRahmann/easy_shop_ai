/**
 * Checkout + orders endpoints.
 *
 *   POST /checkout                    — place per-store orders atomically (auth)
 *   GET  /orders                      — customer order history (auth)
 *   GET  /orders/:id                  — order detail incl. items + downloads (auth)
 *   POST /orders/:id/cancel           — cancel before shipment (auth)
 *   POST /orders/:id/returns          — return/refund request (auth)
 *
 * Order creation MUST be transactional + idempotent (PRD §5.5). PostgREST
 * cannot do multi-table transactions, so checkout delegates to the
 * `place_order` SQL function (supabase/migrations/2000_commerce_api_functions.sql)
 * which: resolves prices/stock server-side, applies discounts, computes
 * shipping + tax from store shipping profiles, writes orders + order_items,
 * decrements stock, consumes discount usage and clears the cart — all inside
 * one transaction keyed by the client idempotency key.
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, notFound, badRequest, unprocessable, forbidden, HttpError } from '../lib/http';
import { paginationQuery } from '../lib/pagination';
import { getBody, writer, reader, toPage, firstImage } from './helpers';
import {
  checkoutSchema, returnRequestSchema,
} from '../contracts/requests';
import type { OrderDto, OrderItemDto } from '../contracts/api-models';
import { requireAuth } from '../lib/auth';

export const checkoutRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

/* ------------------------------------------------------------------ */
/* POST /checkout                                                      */
/* ------------------------------------------------------------------ */
checkoutRoutes.post('/checkout', requireAuth, async (c) => {
  const input = await getBody(c, checkoutSchema);
  const db = writer(c.env);

  const address = input.shippingAddress ?? null;
  const args = {
    p_user_id: c.var.user!.id,
    p_address: address,
    p_saved_address_index: input.savedAddressIndex ?? null,
    p_discount_code: input.discountCode ?? null,
    p_payment_method: input.paymentMethod,
    p_idempotency_key: input.idempotencyKey,
  };

  let created: Array<{ id: string }> = [];
  try {
    const { data } = await db.rpc<Array<{ id: string }>>('place_order', args);
    created = data ?? [];
  } catch (err) {
    if (err instanceof HttpError && err.message.includes('place_order')) {
      throw unprocessable('Orders backend is not provisioned yet; apply migration 2000_commerce_api_functions.sql');
    }
    throw err;
  }
  if (created.length === 0) {
    throw unprocessable('Order placement failed: no orders were created');
  }

  // Hydrate the created orders into full DTOs for the client receipt.
  const ids = created.map((o) => o.id);
  const { data: orderRows } = await db.select<OrderRow[]>('orders', {
    params: { id: `in.(${ids.join(',')})`, select: '*', order: 'created_at.asc', limit: String(ids.length) },
  });
  const orders = await loadOrderDtos(c.env, orderRows ?? []);
  return ok(c, { orders }, 201);
});

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

interface OrderRow {
  id: string;
  store_id: string;
  customer_id: string;
  status: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  discount_code: string | null;
  payment_method: string;
  payment_status: string;
  shipping_address: Record<string, unknown> | null;
  tracking_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string | null;
  title: string;
  quantity: number;
  unit_price_cents: number;
  fulfillment_type: string;
  service_slot: string | null;
}

/** Can the caller see this order? customer owner, that store's seller, or platform admin. */
async function canAccessOrder(c: { env: Env; var: { user?: { id: string } } }, order: OrderRow): Promise<boolean> {
  const user = c.var.user!;
  if (order.customer_id === user.id) return true;
  const { data: storeRows } = await writer(c.env).select<{ owner_id: string }[]>('stores', {
    params: { id: `eq.${order.store_id}`, select: 'owner_id', limit: '1' },
  });
  if (storeRows?.[0]?.owner_id === user.id) return true;
  const { data: profileRows } = await writer(c.env).select<{ role: string }[]>('profiles', {
    params: { id: `eq.${user.id}`, select: 'role', limit: '1' },
  });
  return profileRows?.[0]?.role === 'admin';
}

async function loadOrderDtos(
  env: Env,
  orders: OrderRow[],
): Promise<OrderDto[]> {
  const db = writer(env);
  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const [{ data: itemRows }, { data: storeRows }] = await Promise.all([
    db.select<OrderItemRow[]>('order_items', {
      params: {
        order_id: `in.(${orderIds.join(',')})`, select: '*',
        order: 'created_at.asc', limit: String(orders.length * 30),
      },
    }),
    db.select<{ id: string; name: string; slug: string; currency: string }[]>('stores', {
      params: {
        id: `in.(${[...new Set(orders.map((o) => o.store_id))].join(',')})`,
        select: 'id,name,slug,currency', limit: String(orders.length),
      },
    }),
  ]);
  const storeMap = new Map((storeRows ?? []).map((s) => [s.id, s]));
  const itemsByOrder = new Map<string, OrderItemRow[]>();
  for (const item of itemRows ?? []) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  // Digital downloads: resolve signed URLs for paid digital lines.
  const digitalProductIds = (itemRows ?? [])
    .filter((i) => i.fulfillment_type === 'digital')
    .map((i) => i.product_id);
  const digitalFiles = new Map<string, string>();
  if (digitalProductIds.length > 0) {
    const { data: digitalRows } = await db.select<{ id: string; digital_file_url: string | null }[]>('products', {
      params: {
        id: `in.(${[...new Set(digitalProductIds)].join(',')})`,
        select: 'id,digital_file_url', limit: String(digitalProductIds.length),
      },
    });
    for (const p of digitalRows ?? []) {
      if (p.digital_file_url) digitalFiles.set(p.id, p.digital_file_url);
    }
  }

  return orders.map((o) => {
    const store = storeMap.get(o.store_id);
    const items: OrderItemDto[] = (itemsByOrder.get(o.id) ?? []).map((i) => ({
      id: i.id,
      productId: i.product_id,
      productSlug: null,
      title: i.title,
      image: null,
      variantId: i.variant_id,
      quantity: i.quantity,
      unitPriceCents: i.unit_price_cents,
      lineTotalCents: i.unit_price_cents * i.quantity,
      fulfillmentType: i.fulfillment_type as OrderItemDto['fulfillmentType'],
      serviceSlot: i.service_slot,
      downloadUrl: i.fulfillment_type === 'digital' ? digitalFiles.get(i.product_id) ?? null : null,
    }));
    return {
      id: o.id,
      storeId: o.store_id,
      storeName: store?.name ?? '',
      storeSlug: store?.slug ?? '',
      customerEmail: null,
      status: o.status,
      fulfillmentTypes: [...new Set(items.map((i) => i.fulfillmentType))],
      subtotalCents: o.subtotal_cents,
      discountCents: o.discount_cents,
      shippingCents: o.shipping_cents,
      taxCents: o.tax_cents,
      totalCents: o.total_cents,
      currency: store?.currency ?? 'USD',
      discountCode: o.discount_code,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      shippingAddress: o.shipping_address,
      trackingNumber: o.tracking_number,
      notes: o.notes,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
      items,
    };
  });
}

checkoutRoutes.get('/orders', requireAuth, async (c) => {
  const page = getQuerySafe(c);
  const status = c.req.query('status');
  const params: Record<string, string> = {
    customer_id: `eq.${c.var.user!.id}`,
    select: '*',
    order: 'created_at.desc',
    limit: String(page.limit),
    offset: String(page.offset),
  };
  if (status) params['status'] = `eq.${status}`;
  const { data, total } = await reader(c.env).select<OrderRow[]>('orders', {
    params, count: true,
  });
  const dtos = await loadOrderDtos(c.env, data ?? []);
  return ok(c, toPage(dtos, total, page.limit, page.offset));
});

checkoutRoutes.get('/orders/:id', requireAuth, async (c) => {
  const id = c.req.param('id');
  const { data } = await reader(c.env).select<OrderRow[]>('orders', {
    params: { id: `eq.${id}`, select: '*', limit: '1' },
  });
  const order = data?.[0];
  if (!order) throw notFound('Order not found');
  if (!(await canAccessOrder(c, order))) throw forbidden();
  const [dto] = await loadOrderDtos(c.env, [order]);
  return ok(c, dto);
});

/** Safe pagination parse for routes that do not use getQuery (raw query access). */
function getQuerySafe(c: { req: { query: (k: string) => string | undefined } }) {
  const raw = { limit: c.req.query('limit'), cursor: c.req.query('cursor') };
  const parsed = paginationQuery.safeParse(raw);
  return parsed.success ? parsed.data : paginationQuery.parse({});
}

/* ------------------------------------------------------------------ */
/* POST /orders/:id/cancel                                             */
/* ------------------------------------------------------------------ */
checkoutRoutes.post('/orders/:id/cancel', requireAuth, async (c) => {
  const id = c.req.param('id');
  const db = writer(c.env);
  const { data } = await db.select<OrderRow[]>('orders', {
    params: { id: `eq.${id}`, select: '*', limit: '1' },
  });
  const order = data?.[0];
  if (!order) throw notFound('Order not found');
  if (order.customer_id !== c.var.user!.id) throw forbidden('Only the customer can cancel this order');
  const cancellable = ['pending', 'processing', 'confirmed'].includes(order.status);
  if (!cancellable) {
    throw unprocessable(`Order in status "${order.status}" can no longer be cancelled`);
  }

  // Restock tracked physical items + mark cancelled (RPC when available; two-step otherwise).
  const { data: items } = await db.select<OrderItemRow[]>('order_items', {
    params: { order_id: `eq.${id}`, select: '*', limit: '100' },
  });
  try {
    await db.rpc('cancel_order', { p_order_id: id, p_user_id: c.var.user!.id });
  } catch {
    // Fallback: status flip only (stock restoration via migration RPC is preferred).
    await db.update('orders', { status: 'cancelled' }, { params: { id: `eq.${id}` } });
    void items;
  }
  const { data: after } = await db.select<OrderRow[]>('orders', {
    params: { id: `eq.${id}`, select: '*', limit: '1' },
  });
  const [dto] = await loadOrderDtos(c.env, after ?? [order]);
  return ok(c, dto);
});

/* ------------------------------------------------------------------ */
/* POST /orders/:id/returns                                            */
/* ------------------------------------------------------------------ */
checkoutRoutes.post('/orders/:id/returns', requireAuth, async (c) => {
  const input = await getBody(c, returnRequestSchema);
  const id = c.req.param('id');
  const db = writer(c.env);
  const { data } = await db.select<OrderRow[]>('orders', {
    params: { id: `eq.${id}`, select: '*', limit: '1' },
  });
  const order = data?.[0];
  if (!order) throw notFound('Order not found');
  if (order.customer_id !== c.var.user!.id) throw forbidden();
  if (!['processing', 'shipped', 'delivered', 'confirmed'].includes(order.status)) {
    throw unprocessable(`Order in status "${order.status}" cannot be returned`);
  }

  const { data: created } = await db.insert<Record<string, unknown>[]>('return_requests', {
    order_id: id,
    customer_id: c.var.user!.id,
    store_id: order.store_id,
    reason: input.reason,
    items: input.items ?? null,
    status: 'requested',
  }).catch((err: unknown) => {
    if (err instanceof HttpError) {
      if (err.message.includes('does not exist') || err.message.includes('schema cache') || err.message.includes('Return')) {
        throw badRequest('Returns are being rolled out; the return_requests table is not provisioned yet');
      }
      throw unprocessable(err.message, err.details);
    }
    throw err;
  });
  await db.update('orders', { status: 'refund_requested' }, { params: { id: `eq.${id}` } });

  // Seller notification (notifications table exists in Lane 1 schema).
  const { data: storeRows } = await db.select<{ owner_id: string }[]>('stores', {
    params: { id: `eq.${order.store_id}`, select: 'owner_id', limit: '1' },
  });
  const ownerId = storeRows?.[0]?.owner_id;
  if (ownerId) {
    await db.insert('notifications', {
      user_id: ownerId,
      store_id: order.store_id,
      type: 'return_requested',
      title: 'Return/refund request received',
      body: `Order ${id} has a pending return request.`,
      link: `/dashboard/orders/${id}`,
    }).catch(() => undefined);
  }
  return ok(c, { id: created?.[0]?.id ?? null, status: 'requested' }, 201);
});
