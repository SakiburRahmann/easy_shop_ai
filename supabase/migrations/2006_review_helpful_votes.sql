-- ============================================================================
-- 2006: Review helpfulness votes (Amazon's "Was this review helpful?")
-- ============================================================================
-- Established marketplaces let shoppers vote on review usefulness and surface
-- the counts next to each review. Table is intentionally tiny: +/-1 vote per
-- user per review, unique so re-voting replaces (upsert in the API).
--
-- RLS: enabled with NO policies (service-role/admin API reads and writes
-- only), matching the privacy posture of 0005_privacy_grants.sql.

CREATE TABLE IF NOT EXISTS public.product_review_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vote SMALLINT NOT NULL DEFAULT 1 CHECK (vote IN (1, -1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_review_votes_review
  ON public.product_review_votes(review_id);

ALTER TABLE public.product_review_votes ENABLE ROW LEVEL SECURITY;
