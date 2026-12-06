import { Hono } from 'hono';
import { PaginationQuerySchema, type AdminOverviewDTO } from '@easyshop/shared';
import { resolveModerationStatusesFilter } from '../lib/admin-policy.js';
import { ApiError, jsonOk, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { requireSuperAdmin } from '../middleware/auth.js';
import type { AppEnv } from '../lib/types.js';

export const adminReadRoutes = new Hono<AppEnv>();

adminReadRoutes.get('/admin/overview', requireSuperAdmin, async (c) => {
  const admin = createAdminClient(c.env);
  // Every figure is an exact head:true count or a server-side aggregate, so
  // the overview stays correct at any table size (the previous implementation
  // fetched up to 1000 store rows / 5000 order rows and silently truncated
  // activeStores, suspendedStores and totalGmvCents past those caps).
  const [
    usersRes,
    storesTotalRes,
    storesActiveRes,
    storesSuspendedRes,
    ordersRes,
    gmvRes,
    flaggedProdRevRes,
    flaggedStoreRevRes,
    flaggedQnaRes,
  ] = await Promise.all([
    admin.from('profiles').select('id', { count: 'exact', head: true }),
    admin.from('stores').select('id', { count: 'exact', head: true }),
    admin.from('stores').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    admin.from('stores').select('id', { count: 'exact', head: true }).eq('status', 'suspended'),
    admin.from('orders').select('id', { count: 'exact', head: true }),
    admin.rpc('admin_gmv_cents'),
    admin.from('product_reviews').select('id', { count: 'exact', head: true }).eq('status', 'flagged'),
    admin.from('store_reviews').select('id', { count: 'exact', head: true }).eq('status', 'flagged'),
    admin.from('product_qna').select('id', { count: 'exact', head: true }).eq('status', 'flagged'),
  ]);

  if (gmvRes.error) throw new ApiError(500, 'DB_ERROR', gmvRes.error.message);

  // PostgREST may hand the bigint sum back as a number or a numeric string.
  const gmvCents = Number(gmvRes.data ?? 0) || 0;

  const flaggedProductReviewsCount = flaggedProdRevRes.count ?? 0;
  const flaggedStoreReviewsCount = flaggedStoreRevRes.count ?? 0;

  const overview: AdminOverviewDTO & {
    flaggedProductReviewsCount: number;
    flaggedStoreReviewsCount: number;
    suspendedStoresCount: number;
  } = {
    totalUsers: usersRes.count ?? 0,
    totalStores: storesTotalRes.count ?? 0,
    activeStores: storesActiveRes.count ?? 0,
    totalOrders: ordersRes.count ?? 0,
    totalGmvCents: gmvCents,
    flaggedReviewsCount: flaggedProductReviewsCount + flaggedStoreReviewsCount,
    flaggedQnaCount: flaggedQnaRes.count ?? 0,
    flaggedProductReviewsCount,
    flaggedStoreReviewsCount,
    suspendedStoresCount: storesSuspendedRes.count ?? 0,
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
  const statuses = resolveModerationStatusesFilter(c.req.query('status'));
  const admin = createAdminClient(c.env);
  const [reviewsRes, storeReviewsRes, qnaRes] = await Promise.all([
    admin
      .from('product_reviews')
      .select('*, profiles(full_name), products(title, slug)')
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(50),
    admin
      .from('store_reviews')
      .select('*, profiles(full_name), stores(name, slug)')
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(50),
    admin
      .from('product_qna')
      .select('*, profiles(full_name), products(title, slug)')
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (reviewsRes.error) throw new ApiError(500, 'DB_ERROR', reviewsRes.error.message);
  if (storeReviewsRes.error) throw new ApiError(500, 'DB_ERROR', storeReviewsRes.error.message);
  if (qnaRes.error) throw new ApiError(500, 'DB_ERROR', qnaRes.error.message);

  return jsonOk(c, {
    reviews: reviewsRes.data ?? [],
    storeReviews: storeReviewsRes.data ?? [],
    questions: qnaRes.data ?? [],
  });
});

adminReadRoutes.get('/admin/users', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const term = c.req.query('q');
  const role = c.req.query('role');
  const admin = createAdminClient(c.env);

  let query = admin
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, created_at', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (role === 'customer' || role === 'seller' || role === 'super_admin') {
    query = query.eq('role', role);
  }
  if (term && term.trim()) {
    const safe = term.trim().replace(/[,()]/g, ' ');
    query = query.or(`email.ilike.%${safe}%,full_name.ilike.%${safe}%`);
  }

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data: rows, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const userIds = (rows ?? []).map((r) => String(r.id));
  const storeCountByUser = new Map<string, number>();
  const orderCountByUser = new Map<string, number>();

  if (userIds.length > 0) {
    const [storesRes, ordersRes] = await Promise.all([
      admin.from('stores').select('owner_id').in('owner_id', userIds),
      admin.from('orders').select('customer_id').in('customer_id', userIds),
    ]);
    for (const s of storesRes.data ?? []) {
      const uid = String(s.owner_id);
      storeCountByUser.set(uid, (storeCountByUser.get(uid) ?? 0) + 1);
    }
    for (const o of ordersRes.data ?? []) {
      const uid = String(o.customer_id);
      orderCountByUser.set(uid, (orderCountByUser.get(uid) ?? 0) + 1);
    }
  }

  const users = (rows ?? []).map((r) => ({
    id: String(r.id),
    email: String(r.email ?? ''),
    fullName: String(r.full_name ?? ''),
    avatarUrl: r.avatar_url ?? null,
    role: r.role === 'seller' || r.role === 'super_admin' ? r.role : 'customer',
    storeCount: storeCountByUser.get(String(r.id)) ?? 0,
    orderCount: orderCountByUser.get(String(r.id)) ?? 0,
    createdAt: String(r.created_at ?? ''),
  }));

  return jsonOk(c, users, 200, buildPaginatedMeta(q.page, q.limit, count ?? users.length));
});
