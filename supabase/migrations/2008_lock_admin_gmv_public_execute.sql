-- ============================================================================
-- 2008: Close PUBLIC EXECUTE hole on admin_gmv_cents
--
-- Follow-up to 2007. 2007 revoked EXECUTE from anon and authenticated but NOT
-- from PUBLIC. PostgreSQL grants EXECUTE to PUBLIC on function creation by
-- default, and a role without a direct grant still inherits the privilege
-- through PUBLIC — so the revoke from anon was a no-op and any browser
-- holding the public anon key could read the platform GMV aggregate through
-- PostgREST (verified live on 2026-12-06: anon rpc -> 200, body 15470).
--
-- House pattern per 0004_stock_restore.sql / 2003_semantic_search_filters.sql:
-- REVOKE ... FROM PUBLIC, anon, authenticated, then GRANT to service_role.
-- The 2001/0004 mutation RPCs were already locked this way (re-verified:
-- anon rpc -> 42501 permission denied / runtime guard exception).
--
-- Severity: low (single aggregate figure, no row-level data, no PII), but it
-- is platform-GMV information that belongs behind the super-admin API only.
-- ============================================================================

REVOKE EXECUTE ON FUNCTION public.admin_gmv_cents() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_gmv_cents() TO service_role;
