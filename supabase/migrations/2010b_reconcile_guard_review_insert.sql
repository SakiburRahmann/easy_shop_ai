-- 2010b: reconcile the review-insert guard trigger into migration history
--
-- The dry-run harness (scripts/backups/migration_dry_run.py, PR #318) caught
-- real drift: production carries guard_review_insert_fields() plus INSERT
-- triggers on product_reviews/store_reviews, but NO migration file created
-- them — they were applied by hand to the live database during the
-- verified-purchase review hardening wave. Anything that exists in
-- production but not in the migration files is invisible to fresh replays
-- (staging, restore drills, a second region) and silently diverges.
--
-- This file reconciles the drift: it creates exactly what production has,
-- idempotently. Since production already has identical objects, this
-- migration is a no-op there (CREATE OR REPLACE / DROP IF EXISTS + CREATE
-- IF NOT EXISTS pattern); a fresh replay now builds the same schema.
--
-- Behavior (unchanged from the live objects): a review insert that does not
-- come from the service_role gets verified_purchase forced to false and
-- status forced to 'published' — client-supplied verified_purchase spoofing
-- is dead on arrival (verified-purchase badges stay trustworthy, per the
-- 2026-12-07 review-quality requirement).

CREATE OR REPLACE FUNCTION public.guard_review_insert_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    NEW.verified_purchase := false;
    NEW.status := 'published';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_product_reviews_insert ON public.product_reviews;
CREATE TRIGGER trg_guard_product_reviews_insert
  BEFORE INSERT ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();

DROP TRIGGER IF EXISTS trg_guard_store_reviews_insert ON public.store_reviews;
CREATE TRIGGER trg_guard_store_reviews_insert
  BEFORE INSERT ON public.store_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();
