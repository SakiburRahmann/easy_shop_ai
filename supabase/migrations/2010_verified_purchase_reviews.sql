-- Verified-purchase badges (2026-12-07 review-quality requirement: reviews
-- must be trustworthy, not AI slop). A review is a "verified purchase" when the
-- reviewer has a PAID order containing the product (product reviews) or at
-- the store (store reviews). The flag is computed at submission time by the
-- engagement API and stored, so read paths need no extra joins and the badge
-- can never contradict the orders ledger. This migration backfills the
-- existing reviews from the same ledger definition.

ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS verified_purchase boolean NOT NULL DEFAULT false;

ALTER TABLE public.store_reviews
  ADD COLUMN IF NOT EXISTS verified_purchase boolean NOT NULL DEFAULT false;

UPDATE public.product_reviews pr
SET verified_purchase = true
WHERE EXISTS (
  SELECT 1
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = pr.user_id
    AND o.payment_status = 'paid'
    AND oi.product_id = pr.product_id
);

UPDATE public.store_reviews sr
SET verified_purchase = true
WHERE EXISTS (
  SELECT 1
  FROM public.orders o
  WHERE o.customer_id = sr.user_id
    AND o.store_id = sr.store_id
    AND o.payment_status = 'paid'
);
