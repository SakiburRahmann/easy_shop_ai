-- 2013_drop_restore_drill_schema.sql
--
-- Security-hygiene cleanup (follow-up 1 of maintainer's 2026-12-16 01:00Z live-DB
-- audit, posted after the owner P0 rls_disabled_in_public resolution).
--
-- What this removes: the leftover scratch schema
-- restore_drill_20261210172019 — the remains of the 2026-12-10 backup
-- restore rehearsal (scripts/backups/restore_drill.py).
--
-- Why it must not linger:
--   * restore_drill.py creates restore_drill_<stamp> schemas with plain
--     text-typed copies of PRODUCTION customer data (carts, cart_items,
--     chat_conversations, chat_messages) and drops the schema at the end of
--     a clean run. The 2026-12-10 17:20Z run was interrupted before the
--     final DROP, so the scratch schema survived with 941 rows of copied
--     customer data.
--   * Scratch schemas live outside the RLS regime (no policies, no grants
--     hardening): any holder of a database credential can read them freely,
--     and any future tooling that sweeps non-public schemas will find
--     customer rows that were supposed to be transient. Not exposed via
--     PostgREST (public schema only) — this is defense in depth, not a
--     live leak.
--   * Evidence is already on record: docs/RUNBOOK.md "Restore drill
--     evidence" documents the PASS (30 tables / 2,579 rows) and the bug the
--     rehearsal caught. The scratch copy serves no further purpose.
--
-- Scope guard: this migration drops EXACTLY the recorded leftover stamp —
-- it never pattern-matches restore_drill_* (a future drill running
-- concurrently must not be destroyed mid-rehearsal). Recurrence is a
-- restore_drill.py concern (cleanup belongs in its finally path — flagged
-- to the backups lane); the db-migrate hard gate now guards the public
-- schema, and this migration removes the one known non-public residue.
--
-- Idempotent: IF EXISTS semantics make this a clean no-op once dropped, and
-- a no-op in the migration dry-run harness scratch environment (project
-- 7.6), where the drill schema never existed.

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n
  FROM information_schema.schemata
  WHERE schema_name = 'restore_drill_20261210172019';
  IF n > 0 THEN
    EXECUTE 'DROP SCHEMA restore_drill_20261210172019 CASCADE';
    RAISE NOTICE 'dropped leftover restore-drill scratch schema restore_drill_20261210172019';
  ELSE
    RAISE NOTICE 'no leftover drill schema present (already clean)';
  END IF;
END $$;
