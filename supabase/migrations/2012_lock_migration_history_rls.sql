-- SECURITY: lock the migration bookkeeping table (owner directive 2026-12-15).
-- Supabase flagged CRITICAL rls_disabled_in_public on project easy_shop_ai:
-- public._migration_history was created by .github/workflows/db-migrate.yml
-- without RLS, so anyone holding the project URL could read, edit and delete
-- its rows (verified live: anon REST read returned 200 before the fix).
--
-- Fix contract:
--   * RLS enabled, NO policies => anon/authenticated are denied everything.
--   * The migrate workflow connects as the table OWNER; owners bypass RLS
--     unless FORCE ROW LEVEL SECURITY is set, so bookkeeping keeps working.
--   * REVOKE strips the default anon/authenticated table grants (belt and
--     braces — RLS alone already denies).
--   * db-migrate.yml bootstrap now enables RLS on CREATE so a fresh
--     environment can never regress, and a post-apply CI guard fails the
--     build if ANY public table has RLS disabled.
--
-- Tolerant of a missing table on purpose: the dry-run harness (charter 7.6)
-- replays every migration into a scratch schema where the workflow bootstrap
-- has not created this table; there both statements are clean no-ops.
-- Idempotent: safe to re-run (ENABLE is a no-op when already on).

ALTER TABLE IF EXISTS public._migration_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    REVOKE ALL ON public._migration_history FROM anon, authenticated;
EXCEPTION
    WHEN undefined_table THEN NULL;
END $$;
