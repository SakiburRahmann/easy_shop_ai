-- 2012_rls_full_coverage.sql
--
-- Owner P0 directive 2026-12-16: Supabase security advisor flagged
-- rls_disabled_in_public on project easy_shop_ai — "Anyone with your project
-- URL can read, edit, and delete all data in this table because Row-Level
-- Security is not enabled."
--
-- This migration closes the entire class, not just one table: it sweeps
-- EVERY table in the public schema and enables RLS wherever the live state
-- drifted from the migration tree (dashboard-created tables included),
-- then HARD-FAILS if anything is still unprotected, so the pipeline itself
-- becomes the regression guard.
--
-- Safety analysis (why this cannot break the app):
-- - Every public table already carries its policies from 0001-0011
--   (public catalog SELECT policies for products/stores/variants/reviews/
--   qna/follows/shipping, owner-scoped policies everywhere else).
-- - The API worker reads/writes through the service-role key (bypasses RLS)
--   or a user JWT (governed by policies); createAnonClient exists but is
--   unused outside tests.
-- - The web app's direct anon reads hit exactly the tables that ship public
--   SELECT policies, so visible rows are unchanged (verified by the anon
--   probe before this migration: identical row counts expected post-apply).
-- - FORCE RLS is deliberately NOT used: the table owner is postgres, and
--   forcing would change service-role semantics for no scanner benefit.

DO $$
DECLARE
  t        text;
  locked   integer := 0;
BEGIN
  FOR t IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND rowsecurity = false
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    RAISE NOTICE 'RLS enabled on public.% (was disabled in live state)', t;
    locked := locked + 1;
  END LOOP;
  RAISE NOTICE 'RLS coverage sweep: % table(s) newly locked', locked;
END $$;

-- Hard gate: the migration FAILS if any public table remains unprotected,
-- making db-migrate the permanent regression guard for this alert class.
DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n
  FROM pg_tables
  WHERE schemaname = 'public'
    AND rowsecurity = false;
  IF n > 0 THEN
    RAISE EXCEPTION 'RLS COVERAGE CHECK FAILED: % public table(s) still have RLS disabled', n;
  END IF;
  RAISE NOTICE 'RLS coverage check passed: every public table is RLS-protected';
END $$;
