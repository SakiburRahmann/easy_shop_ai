-- ============================================================================
-- 2015: Admin overview daily trends (date-range series behind the admin API)
--
-- Problem: GET /admin/overview answers lifetime totals only. The super-admin
-- console has no date-range view of platform activity (orders / revenue /
-- new users / new stores per day) and no export, while the admin reference
-- surfaces (Shopify admin home) are range-based with a trend series plus a
-- CSV download.
--
-- Fix: server-side daily aggregation.
--   * admin_overview_daily(p_days) — SECURITY DEFINER SQL function returning
--     one row per UTC day for the last p_days days (clamped 1..365):
--       day        date     — UTC calendar day
--       orders     bigint   — orders created that day (parity with the
--                            lifetime totalOrders figure: all statuses)
--       gmv_cents  bigint   — revenue-grade GMV created that day, using the
--                            SAME filter as admin_gmv_cents() (migration 2007):
--                            status NOT IN ('cancelled','refunded')
--       new_users  bigint   — profiles created that day
--       new_stores bigint   — stores created that day
--   * EXECUTE locked from creation per the 2008 lesson: REVOKE from PUBLIC,
--     anon and authenticated, GRANT to service_role only (the admin client's
--     key). 2007 initially missed the PUBLIC revoke — a fresh function must
--     not repeat that hole.
--   * idx_orders_created_at: the series window-scans orders.created_at; the
--     profiles/stores tables stay small enough to not warrant indexes.
--
-- Calling pattern: GET /admin/overview/trends?days=7|30|90 and
-- GET /admin/overview/export.csv?days=7|30|90 (apps/api admin-read.ts),
-- both requireSuperAdmin, so the aggregate never leaves the admin API.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

CREATE OR REPLACE FUNCTION public.admin_overview_daily(p_days integer DEFAULT 30)
RETURNS TABLE (
  day date,
  orders bigint,
  gmv_cents bigint,
  new_users bigint,
  new_stores bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH bounds AS (
    SELECT
      LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)::int AS span,
      (timezone('utc', now()))::date AS today
  ),
  window_start AS (
    SELECT timezone('utc', (b.today - (b.span - 1))::timestamp) AS ts
    FROM bounds b
  ),
  ord AS (
    SELECT timezone('utc', o.created_at)::date AS d,
           COUNT(*)::bigint AS cnt,
           COALESCE(
             SUM(o.total_cents) FILTER (
               WHERE o.status NOT IN ('cancelled', 'refunded')
                 AND o.total_cents IS NOT NULL
             ),
             0
           )::bigint AS gmv
    FROM public.orders o, window_start w
    WHERE o.created_at >= w.ts
    GROUP BY 1
  ),
  usr AS (
    SELECT timezone('utc', p.created_at)::date AS d, COUNT(*)::bigint AS cnt
    FROM public.profiles p, window_start w
    WHERE p.created_at >= w.ts
    GROUP BY 1
  ),
  st AS (
    SELECT timezone('utc', s.created_at)::date AS d, COUNT(*)::bigint AS cnt
    FROM public.stores s, window_start w
    WHERE s.created_at >= w.ts
    GROUP BY 1
  )
  SELECT
    gs.d::date AS day,
    COALESCE(o.cnt, 0)::bigint AS orders,
    COALESCE(o.gmv, 0)::bigint AS gmv_cents,
    COALESCE(u.cnt, 0)::bigint AS new_users,
    COALESCE(s.cnt, 0)::bigint AS new_stores
  FROM (
    SELECT generate_series(
      (SELECT (b.today - (b.span - 1)) FROM bounds b),
      (SELECT b.today FROM bounds b),
      INTERVAL '1 day'
    )::date AS d
  ) gs
  LEFT JOIN ord o ON o.d = gs.d
  LEFT JOIN usr u ON u.d = gs.d
  LEFT JOIN st s ON s.d = gs.d
  ORDER BY gs.d
$$;

-- The daily series is admin-only platform information. Lock it down from
-- creation (the 2008 discipline): PUBLIC grants EXECUTE by default on
-- function creation, and a role without a direct grant inherits through
-- PUBLIC — so revoke from PUBLIC explicitly.
REVOKE EXECUTE ON FUNCTION public.admin_overview_daily(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview_daily(integer) TO service_role;
