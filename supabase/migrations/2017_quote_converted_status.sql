-- 2017: quote → order conversion.
-- A buyer-accepted quote can now become a real order (POST /quotes/:id/order).
-- The quote row records that terminal state as 'converted' so the seller's
-- quotes tab and the buyer's quotes page both tell the truth: this deal is no
-- longer an open negotiation, it became an order in the normal pipeline.
ALTER TABLE public.quote_requests DROP CONSTRAINT IF EXISTS quote_requests_status_check;

ALTER TABLE public.quote_requests
  ADD CONSTRAINT quote_requests_status_check
  CHECK (status IN ('pending', 'quoted', 'accepted', 'declined', 'converted'));
