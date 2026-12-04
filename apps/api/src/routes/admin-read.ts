import { Hono } from 'hono';
import { PaginationQuerySchema, type AdminOverviewDTO } from '@easyshop/shared';
import { ApiError, jsonOk, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { requireSuperAdmin } from '../middleware/auth.js';
import type { AppEnv } from '../lib/types.js';

export const adminReadRoutes = new Hono<AppEnv>();

adminReadRoutes.get('/admin/overview', requireSuperAdmin, async (c) => {
  const admin = createAdminClient(c.env);

  const [usersRes, storesRes, ordersRes, flaggedRevRes, flaggedQnaRes] = await Promise.all([
    admin.from('profiles').select('id', { count: 'exact', head: true }),
    admin.from('stores').select('status', { count: 'exact' }).limit(1000),
    admin.from('orders').select('total_cents, status', { count: 'exact' }).limit(5000),
    admin.from('product_reviews').select('id', { count: 'exact', head: true }).eq('status', 'flagged'),
    admin.from('product_qna').select('id', { count: 'exact', head: true }).eq('status', 'flagged'),
  ]);

  const gmvCents = (ordersRes.data ?? [])
    .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
    .reduce((sum, o) => sum + Number(o.total_cents ?? 0), 0);

  const overview: AdminOverviewDTO = {
    totalUsers: usersRes.count ?? 0,
    totalStores: storesRes.count ?? (storesRes.data ?? []).length,
    activeStores: (storesRes.data ?? []).filter((s) => s.status === 'active').length,
    totalOrders: ordersRes.count ?? (ordersRes.data ?? []).length,
    totalGmvCents: gmvCents,
    flaggedReviewsCount: flaggedRevRes.count ?? 0,
    flaggedQnaCount: flaggedQnaRes.count ?? 0,
  };

  return jsonOk(c, overview);
});

adminReadRoutes.get('/admin/stores', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const term = c.req.query('q');
  const status = c.req.query('status');
  const admin = createAdminClient(c.env);

  let query = admin.from('stores').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  if (term && term.trim()) {
    const safe = term.trim().replace(/[,()]/g, ' ');
    query = query.or(`name.ilike.%${safe}%,slug.ilike.%${safe}%`);
  }

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  return jsonOk(
    c,
    (data ?? []).map(mapStoreRow),
    200,
    buildPaginatedMeta(q.page, q.limit, count ?? (data ?? []).length)
  );
});

adminReadRoutes.get('/admin/products', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const term = c.req.query('q');
  const status = c.req.query('status');
  const admin = createAdminClient(c.env);

  let query = admin
    .from('products')
    .select('*, stores(name, slug)', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  if (term && term.trim()) {
    const safe = term.trim().replace(/[,()]/g, ' ');
    query = query.ilike('title', `%${safe}%`);
  }

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  return jsonOk(
    c,
    (data ?? []).map((r) => mapProductRow(r)),
    200,
    buildPaginatedMeta(q.page, q.limit, count ?? (data ?? []).length)
  );
});

adminReadRoutes.get('/admin/moderation', requireSuperAdmin, async (c) => {
  const admin = createAdminClient(c.env);
  const [reviewsRes, qnaRes] = await Promise.all([
    admin
      .from('product_reviews')
      .select('*, profiles(full_name), products(title)')
      .in('status', ['flagged', 'published'])
      .order('created_at', { ascending: false })
      .limit(50),
    admin
      .from('product_qna')
      .select('*, profiles(full_name), products(title)')
      .in('status', ['flagged', 'published'])
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  return jsonOk(c, {
    reviews: reviewsRes.data ?? [],
    questions: qnaRes.data ?? [],
  });
});
