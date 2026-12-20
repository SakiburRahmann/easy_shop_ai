-- 2019_scope_variants_rls.sql
--
-- issue tracker SEC-12 (P2, kept OPEN with narrowed evidence by maintainer's
-- status sweep 2026-12-20): public.product_variants carried
-- "variants_read_public" (SELECT USING (true)) since migration 0001 —
-- anyone with the project URL could read variants (price, SKU, stock,
-- option values) of draft/suspended/archived products whose parent row is
-- correctly hidden by "products_read_active_or_owner" (0001:838-840,
-- status = 'active' OR store owner/super-admin). Unreleased-product
-- inventory leaking through the anon surface is exactly the class 2014
-- closed for shipping_profiles.
--
-- CONSUMER AUDIT (evidence the tightening cannot break the app):
-- - apps/api readers of product_variants (marketplace.ts, seller.ts,
--   cart.ts, checkout.ts, chat.ts, orders.ts) ALL read through
--   createAdminClient (SUPABASE_SECRET_KEY), which bypasses RLS entirely.
-- - apps/web/src and apps/mobile/src: ZERO product_variants references —
--   neither client ever queries PostgREST directly.
-- - Buyer order history is unaffected: order_items_read_participant
--   (0001:901-906) resolves via orders, never through product_variants.
--
-- CHANGE: re-create "variants_read_public" (name kept for audit-history
-- continuity) scoping visibility to the PARENT PRODUCT's visibility —
-- mirroring products_read_active_or_owner / stores read policy (0001:809):
--   anon / other buyers  -> variants of active products only;
--   store owner          -> variants of their own products, any status
--                           (seller studio keeps working on draft/suspended
--                           catalogs for user-JWT PostgREST sessions too);
--   super admin          -> unchanged.
-- The subquery joins products+stores inside the policy expression exactly
-- like the proven "variants_write_owner" (0001:849-850) — same pattern, no
-- recursion cycle. Per-row lookup rides idx_variants_product (0001:232) and
-- the products PK, so storefront-scale scans stay indexed.
--
-- The db-security-audit workflow inventories policies on every migration
-- push and will surface the new definition; db-migrate dry-run replays this
-- into a scratch schema before it can touch production.
--
-- Idempotent: DROP POLICY IF EXISTS before CREATE.

DROP POLICY IF EXISTS "variants_read_public" ON public.product_variants;

CREATE POLICY "variants_read_public" ON public.product_variants FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.products p
      LEFT JOIN public.stores s ON s.id = p.store_id
      WHERE p.id = product_id
        AND (
          p.status = 'active'
          OR s.owner_id = auth.uid()
          OR public.is_super_admin()
        )
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_variants'
      AND policyname = 'variants_read_public'
  ) THEN
    RAISE EXCEPTION '2019: variants_read_public re-creation failed — anon read path would be broken';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_variants'
      AND policyname = 'variants_write_owner'
  ) THEN
    RAISE EXCEPTION '2019: variants_write_owner is missing — seller write path would be broken';
  END IF;
END $$;
