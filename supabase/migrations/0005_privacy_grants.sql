-- Migration 0005: Profile privacy and promo-code confidentiality.

-- ============================================================================
-- 1. PROFILES
-- The name, avatar and role stay public: reviews and store pages show them.
-- Email, phone and saved addresses are personal data. They are served only by
-- the Worker to the signed-in owner, so browsers no longer need table access
-- to those columns.
-- Clients that read profiles directly must name the public columns
-- (`select=id,full_name,avatar_url,role`); `select=*` is rejected by design.
-- ============================================================================
REVOKE SELECT ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, full_name, avatar_url, role, created_at) ON public.profiles TO anon, authenticated;

-- ============================================================================
-- 2. DISCOUNTS
-- Promo codes are shared by a store with the customers it chooses. The old
-- policy let any browser list every active code of every store. Codes are
-- checked by the Worker (`POST /discounts/validate`, `POST /checkout`), so only
-- the store owner keeps direct read access.
-- ============================================================================
DROP POLICY IF EXISTS "discounts_read_active_or_owner" ON public.discounts;
DROP POLICY IF EXISTS "discounts_read_owner" ON public.discounts;
CREATE POLICY "discounts_read_owner" ON public.discounts FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = discounts.store_id AND s.owner_id = auth.uid()));
