/**
 * Platform Super-Admin Console endpoints (PRD §3.8). Role-gated.
 *   GET  /admin/metrics               — platform-wide counters + GMV
 *   GET  /admin/stores                — all stores incl. suspended (moderation)
 *   POST /admin/stores/:id/:action    — suspend | restore | feature | unfeature
 *   GET  /admin/reviews               — reviews awaiting moderation (non-published)
 *   POST /admin/reviews/:id/moderate  — publish | suspend a review
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, forbidden, unprocessable, HttpError } from '../lib/http';
import { paginationQuery } from '../lib/pagination';
import { reader, writer, toPage } from './helpers';
import { requireAuth } from '../lib/auth';

export const adminRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

/** Reject non-admin callers (profile.role === 'admin'). */
async function requireAdmin(
  c: { env: Env; var: { user?: { id: string } } },
): Promise<void> {
  const user = c.var.user;
  if (!user) throw forbidden();
  const { data } = await writer(c.env).select<{ role: string }[]>('profiles', {
    params: { id: `eq.${user.id}`, select: 'role', limit: '1' },
  });
  if (data?.[0]?.role !== 'admin') throw forbidden('Platform admin role required');
}

adminRoutes.use('/admin/*', async (c, next) => {
  await requireAdmin(c);
  await next();
});

adminRoutes.get('/admin/metrics', async (c) => {
  const db = reader(c);
  const [users, stores, products, orders] = await Promise.all([
    db.select<unknown[]>('profiles', { params: { select: 'id', limit: '0' }, count: true }),
    db.select<unknown[]>('stores', { params: { select: 'id', limit: '0' }, count: true }),
    db.select<unknown[]>('products', { params: { select: 'id', limit: '0' }, count: true }),
    db.select<unknown[]>('orders', { params: { select: 'id', limit: '0' }, count: true }),
  ]);
  // GMV: bounded scan (upgrade path: admin_metrics SQL RPC with SUM).
  const { data: orderTotals } = await writer(c).select<{ total_cents: number }[]>('orders', {
    params: { select: 'total_cents', order: 'created_at.desc', limit: '2000' },
  });
  const gmvCents = (orderTotals ?? []).reduce((s, o) => s + (o.total_cents ?? 0), 0);
  return ok(c, {
    users: users.total ?? 0,
    stores: stores.total ?? 0,
    products: products.total ?? 0,
    orders: orders.total ?? 0,
    gmvCents,
    computedFrom: Math.min((orderTotals ?? []).length, 2000),
  });
});

adminRoutes.get('/admin/stores', async (c) => {
  const page = paginationQuery.parse({ limit: c.req.query('limit'), cursor: c.req.query('cursor') });
  const status = c.req.query('status');
  const params: Record<string, string> = {
    select: '*', order: 'created_at.desc',
    limit: String(page.limit), offset: String(page.offset),
  };
  if (status) params['status'] = `eq.${status}`;
  const { data, total } = await writer(c).select<Record<string, never>[]>('stores', {
    params, count: true,
  });
  const items = (data ?? []).map((r) => {
    const row = r as unknown as Record<string, unknown>;
    return {
      id: row.id, slug: row.slug, name: row.name, status: row.status,
      isFeatured: row.is_featured, categoryId: row.category_id,
      ownerId: row.owner_id, productCount: row.product_count,
      salesCount: row.sales_count, createdAt: row.created_at,
    };
  });
  return ok(c, toPage(items, total, page.limit, page.offset));
});

adminRoutes.post('/admin/stores/:id/:action', async (c) => {
  const id = c.req.param('id');
  const action = c.req.param('action');
  const patch: Record<string, unknown> = {};
  switch (action) {
    case 'suspend': patch['status'] = 'suspended'; break;
    case 'restore': patch['status'] = 'active'; break;
    case 'feature': patch['is_featured'] = true; break;
    case 'unfeature': patch['is_featured'] = false; break;
    default: throw unprocessable(`Unknown action "${action}"`);
  }
  await writer(c).update('stores', patch, { params: { id: `eq.${id}` } });
  return ok(c, { id, ...patch });
});

adminRoutes.get('/admin/reviews', async (c) => {
  const page = paginationQuery.parse({ limit: c.req.query('limit'), cursor: c.req.query('cursor') });
  const db = writer(c);
  const { data: storeReviews, total } = await db.select<Record<string, never>[]>('store_reviews', {
    params: {
      status: 'neq.published', select: '*',
      order: 'created_at.desc', limit: String(page.limit), offset: String(page.offset),
    },
    count: true,
  });
  const items = (storeReviews ?? []).map((r) => {
    const row = r as unknown as Record<string, unknown>;
    return { type: 'store_review', ...row };
  });
  return ok(c, toPage(items, total, page.limit, page.offset));
});

adminRoutes.post('/admin/reviews/:id/moderate', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const status = (body as { status?: string })?.status;
  if (status !== 'published' && status !== 'suspended') {
    throw unprocessable('status must be "published" or "suspended"');
  }
  await writer(c).update('store_reviews', { status }, { params: { id: `eq.${id}` } });
  return ok(c, { id, status });
});
