-- ============================================================================
-- 2007: Exact-scale admin overview aggregates
--
-- Problem: GET /admin/overview computed totalGmvCents by fetching up to 5000
-- order rows and summing them inside the Worker, and computed
-- activeStores/suspendedStores by fetching up to 1000 store rows. Both are
-- silently WRONG past the caps (GMV under-counts once the 5001st order lands;
-- active/suspended under-count once store #1001 exists) and the row shipping
-- makes the endpoint heavier on every call as the platform grows.
--
-- Fix: server-side aggregates.
--   * admin_gmv_cents() — SECURITY DEFINER SQL function summing total_cents
--     over all orders, excluding cancelled/refunded (exact behavior parity
--     with the old in-Worker filter). EXECUTE is restricted to service_role
--     (the admin client's key) so the aggregate number is not publicly
--     callable.
--   * Store/user/order/flagged counts move to head:true exact-count queries
--     (no rows shipped, exact at any scale).
--
-- The API response DTO is unchanged, so existing admin dashboards are
-- unaffected — the numbers just stop truncating.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- admin_gmv_cents() — gross merchandise value in cents across ALL orders,
-- excluding cancelled and refunded (same filter the Worker used inline).
-- SECURITY DEFINER + fixed search_path matches the house RPC style of
-- 2001_atomic_order_writes.sql; STABLE so the planner can cache within a
-- statement.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_gmv_cents()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(total_cents), 0)::bigint
  FROM public.orders
  WHERE status NOT IN ('cancelled', 'refunded')
    AND total_cents IS NOT NULL
$$;

-- Aggregate over the whole orders table is admin-only information: the admin
-- API calls it with the service key; anon/authenticated roles must not be
-- able to resolve platform GMV directly.
REVOKE EXECUTE ON FUNCTION public.admin_gmv_cents() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_gmv_cents() TO service_role;
