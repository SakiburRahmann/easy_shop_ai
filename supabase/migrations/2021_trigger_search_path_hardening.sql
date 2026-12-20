-- 2021_trigger_search_path_hardening.sql
--
-- BUG_REGISTER SEC-14 (P3/P2, OPEN on the 2026-12-20 board-truth sweep):
-- trigger functions that lack an explicit `SET search_path` resolve every
-- unqualified name through the CALLING session's search_path at runtime —
-- the classic trigger search_path hijack surface (a hostile session that
-- can create objects in an earlier schema could shadow a table/function
-- the trigger body touches). Postgres 15+ emits CVE-2018-1058-class
-- warnings for exactly this pattern; the SECURITY DEFINER trigger guards
-- (0003/2010b/2011) all already carry `SET search_path = public` — the
-- sweep found exactly TWO trigger functions without it:
--
--   set_updated_at()           (0001:8-15)  — plain plpgsql, no DEFINER
--   record_order_status_event() (2005:27-45) — plain plpgsql, no DEFINER
--
-- Both are non-DEFINER, so privilege escalation is NOT possible, but the
-- unqualified `public.order_status_events` INSERT inside
-- record_order_status_event still resolves via the caller's
-- search_path — a mis-resolved target table is possible in a session with
-- a hostile schema ahead of public. The hardening is therefore defense in
-- depth, not an S0/S1 fix (registered S3 in the board).
--
-- CHANGE: re-create both functions with `SET search_path = public` added,
-- bodies byte-identical otherwise. `set_updated_at` only touches NEW (no
-- name resolution at all) but gets the same pin for uniformity — every
-- trigger function in the schema now carries an explicit search_path, so
-- the next audit sweep can assert "all trigger functions pinned" as one
-- invariant instead of a case-by-case judgment.
--
-- Signature and bodies unchanged; triggers re-attach automatically
-- (CREATE OR REPLACE keeps function identity — no DROP TRIGGER needed,
-- verified by the db-migrate scratch replay on this branch).
--
-- Idempotent: CREATE OR REPLACE.

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_order_status_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_status_events(order_id, from_status, to_status)
    VALUES (NEW.id, NULL, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_status_events(order_id, from_status, to_status)
    VALUES (NEW.id, OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;
