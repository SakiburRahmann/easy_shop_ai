-- 2028: SEC-25 corrective — trigger return contract + effective hard gates.
--
-- 2027 is FROZEN (applied to production 2026-12-28 17:29:01Z, sha256-tracked
-- in migration_freeze.json) and is NOT amended here. This follow-up repairs
-- two defects found in the independent review of 2027:
--
-- (1) Trigger return contract: guard_direct_client_writes() returned NEW on
--     its allowed path. In a BEFORE DELETE trigger NEW is unassigned (NULL),
--     and a BEFORE trigger returning NULL silently SKIPS the row deletion —
--     so every service_role DELETE on the guarded tables was a silent no-op
--     (live Worker impact: the unfollow endpoint deletes store_follows and
--     only checks error, not deleted-count). 0003's
--     guard_financial_tables_write() shares the same latent shape. Both now
--     branch on TG_OP: DELETE returns OLD, everything else returns NEW.
-- (2) The 2027 hard gate filtered pg_policies.cmd IN ('U', 'A').
--     pg_policies.cmd is the full-word text column ('SELECT'/'INSERT'/
--     'UPDATE'/'DELETE'/'ALL') — the one-letter codes belong to
--     pg_policy.polcmd, a different catalog — so Gate 1 matched nothing and
--     could never fail. 2028 installs the corrected gate over the final
--     policy state, and extends Gate 2 with the PUBLIC grantee.
--
-- Corrected-gate pre-check (verified against the migration tree before
-- shipping): every surviving FOR UPDATE/ALL policy carries WITH CHECK —
-- profiles_update_own, stores_update_owner, variants_write_owner,
-- collection_products_write, shipping_write_owner, discounts_write_owner,
-- store_ai_owner, contents_write_owner (2027 sweep), websites_write_owner,
-- collections_write_owner, products_write_owner (0001, WITH CHECK inline),
-- posts_write_owner (2026, WITH CHECK inline); orders_update_participant and
-- returns_participant no longer exist (0003 made financial mutations
-- server-authoritative) and the 2027 policy replacements converted the
-- remaining guarded tables to SELECT-only.

-- ============================================================================
-- 1. Correct trigger return contract (function-level fix repairs every
--    trigger site without touching the frozen 2027 file)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_direct_client_writes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Table mutations must execute through the verified API (SEC-25)'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_financial_tables_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Financial and order mutations must execute through the verified API'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- The 0003 column grant on product_reviews predates the lockdown. 2027
-- revoked the table-level UPDATE, but a table-level REVOKE does not remove
-- column-level grants, so this one survived outside the stated invariant
-- ("no client write grants outside the profiles columns") and outside Gate
-- 2's table-level census. It is dead weight since 2027 — the trigger belt
-- blocks every non-service write and the Worker is service-role — so it is
-- revoked to make the grant state match the invariant.
REVOKE UPDATE (rating, title, body) ON public.product_reviews FROM authenticated;

-- ============================================================================
-- 2. Corrected hard gates — they run on every fresh replay and idempotent
--    re-run, making db-migrate the permanent regression guard for the class
--    that 2027's vacuous Gate 1 pretended to be.
-- ============================================================================
DO $$
DECLARE
  n integer;
BEGIN
  -- Gate 1 (corrected): every surviving FOR UPDATE/ALL policy carries
  -- WITH CHECK. pg_policies.cmd is full-word text.
  SELECT count(*) INTO n
  FROM pg_policies
  WHERE schemaname = current_schema()
    AND cmd IN ('UPDATE', 'ALL')
    AND (with_check IS NULL OR with_check = '');
  IF n > 0 THEN
    RAISE EXCEPTION 'SEC-25 GATE 1 FAILED (2028): % public UPDATE/ALL policy/policies without WITH CHECK', n;
  END IF;

  -- Gate 2 (extended): zero anon/authenticated/PUBLIC write grants outside
  -- the profiles column exception (column grants do not appear in
  -- role_table_grants; the vestigial product_reviews column grant was
  -- revoked above).
  SELECT count(*) INTO n
  FROM information_schema.role_table_grants
  WHERE table_schema = current_schema()::text
    AND grantee IN ('anon', 'authenticated', 'PUBLIC')
    AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE');
  IF n > 0 THEN
    RAISE EXCEPTION 'SEC-25 GATE 2 FAILED (2028): % direct client write grant(s) still present', n;
  END IF;

  RAISE NOTICE 'SEC-25 gates passed (2028): trigger return contract corrected; effective gates active';
END $$;
