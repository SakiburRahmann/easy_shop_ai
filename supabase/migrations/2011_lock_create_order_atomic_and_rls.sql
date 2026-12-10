-- ============================================================================
-- 2011: Revoke PUBLIC EXECUTE on create_store_order_atomic + lock review
--       verified_purchase spoofing + pin trigger search_path
-- ============================================================================
-- 1. create_store_order_atomic(jsonb, jsonb) (migration 2001) is SECURITY
--    DEFINER and granted EXECUTE to service_role/postgres without revoking
--    PostgreSQL default EXECUTE from PUBLIC. While trg_guard_orders_write
--    blocks the INSERT branch for anon/authenticated, the idempotency replay
--    SELECT fast-path executes BEFORE the INSERT with SECURITY DEFINER
--    privileges (bypassing RLS). Verified live 2026-12-10: anon RPC returned
--    42501 from the trigger body rather than "permission denied for function".
--    Matches the house pattern from 0004_stock_restore.sql and
--    2008_lock_admin_gmv_public_execute.sql.
REVOKE ALL ON FUNCTION public.create_store_order_atomic(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_store_order_atomic(jsonb, jsonb) TO service_role;

-- 2. Prevent direct PostgREST callers from forging verified_purchase = true
--    (or non-published initial status) when inserting product_reviews or
--    store_reviews. Only the Worker API (service_role) may assert ledger-backed
--    verified purchase flags.
CREATE OR REPLACE FUNCTION public.guard_review_insert_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> service_role THEN
    NEW.verified_purchase := false;
    NEW.status := published;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_product_reviews_insert ON public.product_reviews;
CREATE TRIGGER trg_guard_product_reviews_insert
  BEFORE INSERT ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();

DROP TRIGGER IF EXISTS trg_guard_store_reviews_insert ON public.store_reviews;
CREATE TRIGGER trg_guard_store_reviews_insert
  BEFORE INSERT ON public.store_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();

-- 3. Pin search_path on remaining trigger functions lacking explicit search_path.
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.record_order_status_event() SET search_path = public;
