-- 2014_scope_shipping_profiles_rls.sql
--
-- Owner P0 directive 2026-12-16 follow-through ("no further mistakes like
-- this"): least-privilege pass on the anon-readable surface identified in
-- maintainer's independent security audit (2026-12-15 17:14Z, follow-up 3).
--
-- FINDING: public.shipping_profiles carried "shipping_read_public"
-- (SELECT USING (true)) since migration 0001 — anyone with the project URL
-- could read the marketplace's ENTIRE seller shipping rate sheet (299 rows
-- at audit time: per-store flat rates, free-shipping thresholds, tax rates,
-- pickup flags). Seller business configuration, not storefront content.
--
-- CONSUMER AUDIT (evidence the policy serves no client need):
-- - apps/web/src: ZERO references to shipping_profiles — the static
--   storefront never queries it via PostgREST anon.
-- - apps/api consumers (checkout.ts, cart.ts, marketplace.ts, seller.ts)
--   ALL read it through the admin client (SUPABASE_SECRET_KEY), which
--   bypasses RLS entirely.
-- - API tests (checkout-orders-integrity, cart-availability) mock the REST
--   endpoints and do not exercise RLS policies.
--
-- CHANGE: drop "shipping_read_public". What remains on this table:
-- - "shipping_write_owner" (FOR ALL, owner-scoped via stores.owner_id) —
--   authenticated store owners keep full read/write on their own profiles;
-- - the service-role path used by the API — unaffected (bypasses RLS);
-- - anon — loses SELECT on this table (the intended hardening).
--
-- The db-security-audit workflow (introduced in 2012's companion CI guard)
-- inventories policies on every run and will surface any drift.
--
-- Idempotent: DROP POLICY IF EXISTS; guarded so a re-run cannot silently
-- leave the table without an owner read path.

DROP POLICY IF EXISTS "shipping_read_public" ON public.shipping_profiles;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'shipping_profiles'
      AND policyname = 'shipping_write_owner'
  ) THEN
    RAISE EXCEPTION '2014: shipping_write_owner is missing — seller read path would be broken';
  END IF;
END $$;
