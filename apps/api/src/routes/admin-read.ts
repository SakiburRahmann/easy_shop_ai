import { Hono } from 'hono';
import {
  AdminOverviewRangeQuerySchema,
  PaginationQuerySchema,
  type AdminOverviewDTO,
  type AdminTrendsDTO,
} from '@easyshop/shared';
import { resolveModerationStatusesFilter, sanitizeSearchFilterTerm } from '../lib/admin-policy.js';
import { isValidUuid } from '../lib/cart-checkout-policy.js';
import { serializeCsv } from '../lib/csv.js';
import { ApiError, jsonOk, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { aiSpendModeFor, createAISpendLedger, resolveAISpendConfig, utcDayKey } from '../lib/ai/spend.js';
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

// ---------------------------------------------------------------------------
// Date-range daily trends (migration 2015 admin_overview_daily). Same access
// discipline as the lifetime overview: requireSuperAdmin + the admin
// (service) client; the SQL function's EXECUTE is locked to service_role, so
// the series can only be reached through this route.
// ---------------------------------------------------------------------------
adminReadRoutes.get('/admin/overview/trends', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, AdminOverviewRangeQuerySchema as never) as { days: number };
  const admin = createAdminClient(c.env);
  const rpcRes = await admin.rpc('admin_overview_daily', { p_days: q.days });
  if (rpcRes.error) throw new ApiError(500, 'DB_ERROR', rpcRes.error.message);

  // PostgREST may hand bigint columns back as numbers or numeric strings.
  const rows = (Array.isArray(rpcRes.data) ? rpcRes.data : []) as Record<string, unknown>[];
  const series = rows.map((r) => ({
    day: String(r.day ?? ''),
    orders: Number(r.orders ?? 0) || 0,
    gmvCents: Number(r.gmv_cents ?? 0) || 0,
    newUsers: Number(r.new_users ?? 0) || 0,
    newStores: Number(r.new_stores ?? 0) || 0,
  }));

  const trends: AdminTrendsDTO = { days: q.days, series };
  return jsonOk(c, trends);
});

// CSV download of the same daily series (spreadsheets are where admins take
// these numbers). Serialized by the shared lib/csv.ts serializer, which
// quotes per RFC 4180 and applies the CWE-1236 formula-injection guard; the
// values here are dates and integers, so the guard is belt-and-braces.
adminReadRoutes.get('/admin/overview/export.csv', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, AdminOverviewRangeQuerySchema as never) as { days: number };
  const admin = createAdminClient(c.env);
  const rpcRes = await admin.rpc('admin_overview_daily', { p_days: q.days });
  if (rpcRes.error) throw new ApiError(500, 'DB_ERROR', rpcRes.error.message);

  const rows = (Array.isArray(rpcRes.data) ? rpcRes.data : []) as Record<string, unknown>[];
  const csv = serializeCsv([
    ['day', 'orders', 'gmv_cents', 'new_users', 'new_stores'],
    ...rows.map((r) => [
      String(r.day ?? ''),
      String(Number(r.orders ?? 0) || 0),
      String(Number(r.gmv_cents ?? 0) || 0),
      String(Number(r.new_users ?? 0) || 0),
      String(Number(r.new_stores ?? 0) || 0),
    ]),
  ]);

  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="admin-overview-last-${q.days}-days.csv"`,
  });
});

adminReadRoutes.get('/admin/stores', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const term = c.req.query('q');
  const status = c.req.query('status');
  const admin = createAdminClient(c.env);

  let query = admin.from('stores').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  const safe = sanitizeSearchFilterTerm(term);
  if (safe) {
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
    .select('*, stores(name, slug, currency)', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  const safe = sanitizeSearchFilterTerm(term);
  if (safe) {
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
  const safe = sanitizeSearchFilterTerm(term);
  if (safe) {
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
      admin.from('stores').select('owner_id').in('owner_id', userIds).limit(5000),
      admin.from('orders').select('customer_id').in('customer_id', userIds).limit(5000),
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

// ---------------------------------------------------------------------------
// Admin action audit trail (migration 2016 admin_action_audit). The trail is
// written by every admin mutation (routes/admin.ts via lib/audit.ts) and is
// consumed here: super-admin only, newest first, filterable by actor and by
// entity so "who changed this store/product/user" is one indexed query.
// The table itself is RLS deny-all for client roles — the service client is
// the only path in, same access discipline as the rest of this file.
// ---------------------------------------------------------------------------
adminReadRoutes.get('/admin/action-log', requireSuperAdmin, async (c) => {
  const q = parseQuery(c, PaginationQuerySchema as never) as { page: number; limit: number };
  const actorId = c.req.query('actorId');
  const entityKind = c.req.query('entityKind');
  const entityId = c.req.query('entityId');
  if (actorId && !isValidUuid(actorId)) {
    throw new ApiError(400, 'INVALID_ACTOR_ID', 'actorId must be a valid user ID');
  }
  const admin = createAdminClient(c.env);

  let query = admin
    .from('admin_action_log')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (actorId) query = query.eq('actor_id', actorId);
  if (entityKind) query = query.eq('entity_kind', entityKind);
  if (entityId) query = query.eq('entity_id', entityId);

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const entries = (data ?? []).map((r) => ({
    id: String(r.id),
    actorId: String(r.actor_id),
    action: String(r.action ?? ''),
    entityKind: String(r.entity_kind ?? ''),
    entityId: String(r.entity_id ?? ''),
    details: (r.details ?? {}) as Record<string, unknown>,
    createdAt: String(r.created_at ?? ''),
  }));

  return jsonOk(c, entries, 200, buildPaginatedMeta(q.page, q.limit, count ?? entries.length));
});

// ---------------------------------------------------------------------------
// GET /admin/ai-usage — AI-04 (Charter 9.8/9.7): the founder-facing half of
// the daily AI-spend ledger. Read-only view over the same ledger the
// AiSpendBreaker enforces: today's UTC-day token total, the budget ladder
// (normal / economy / exhausted), and the per-surface split
// (platform-ai | store-chat | seller-ai | unattributed). No user-facing
// caps here (9.8: invisible) — this endpoint exists so real usage can be
// compared against free-tier limits before any limit decision (9.7).
// ---------------------------------------------------------------------------
adminReadRoutes.get('/admin/ai-usage', requireSuperAdmin, async (c) => {
  const config = resolveAISpendConfig(c.env);
  const ledger = createAISpendLedger(c.env);
  let state;
  let ledgerDegraded = false;
  try {
    state = await ledger.snapshot();
  } catch (err) {
    // Ledger outage: report a degraded zero-spend view instead of 500ing —
    // the dashboard must stay readable while the ledger is down.
    console.warn(
      '[admin/ai-usage] ledger snapshot failed:',
      err instanceof Error ? err.message : String(err)
    );
    ledgerDegraded = true;
    state = { day: utcDayKey(Date.now()), used: 0, byRoute: {} };
  }
  return jsonOk(c, {
    day: state.day,
    tokensUsed: state.used,
    budget: config.budget,
    softBudget: config.softBudget,
    breakerState: aiSpendModeFor(state.used, config),
    ledgerDegraded,
    byRoute: state.byRoute,
  });
});
