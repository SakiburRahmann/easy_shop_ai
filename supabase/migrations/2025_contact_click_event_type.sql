-- 2025_contact_click_event_type.sql
--
-- Owner directive 2026-12-20 09:28Z residual: "Contact-click analytics".
-- PR #485 (2022) shipped the WhatsApp/Messenger contact channels, #502 (2023)
-- the business-info block (phone / socials / open-in-maps), #504 (2024) the
-- map pin with Get-directions — but NONE of those click points were measured:
-- the storefront funnel ended at checkout_start. This migration admits ONE
-- new event type, 'contact_click', so the funnel gains a contact dimension.
--
-- One event type, typed dimension (not one enum value per channel): the
-- channel lives in metadata JSONB ({channel: 'whatsapp'|'messenger'|'phone'|
-- 'social'|'maps'|'directions', platform?: string} — the API caps metadata at
-- 2KB via capMetadata). Grouping is metadata->>'channel' on the existing
-- idx_analytics_event_type index; no new index, no new table.
--
-- Consumers (all in the same PR):
-- - POST /stores/:slug/analytics-events whitelist gains 'contact_click'
--   (apps/api/src/routes/stores.ts) — the API boundary is the validation
--   boundary (ARCH-02 rule), this CHECK is the data-integrity backstop.
-- - apps/web/src/lib/storefront-analytics.ts: eventType union extended
--   EXPLICITLY — contact clicks never masquerade as chat_start.
-- - StoreContactFloat + StoreBusinessInfo anchors emit contact_click with a
--   typed channel; the consent gate (analyticsAllowed BEFORE the network
--   sink, #499/#500) applies automatically — undecided/denied visitors emit
--   nothing, ever.
--
-- Idempotent: drops the pre-existing CHECK by DISCOVERY (the 0001 inline
-- constraint's auto-generated name is not assumed), then re-adds it with the
-- extended value set; the guard DO block fails the migration loudly if the
-- end state is wrong.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.store_analytics_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(conid) LIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.store_analytics_events DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.store_analytics_events
  ADD CONSTRAINT store_analytics_events_event_type_check
  CHECK (event_type IN (
    'page_view', 'product_view', 'add_to_cart', 'checkout_start',
    'purchase', 'chat_start', 'contact_click'
  ));

-- Guard: exactly one event_type CHECK must exist and it must admit contact_click.
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n
  FROM pg_constraint
  WHERE conrelid = 'public.store_analytics_events'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(conid) LIKE '%event_type%';
  IF n <> 1 THEN
    RAISE EXCEPTION '2025: expected exactly 1 event_type CHECK on store_analytics_events, found %', n;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.store_analytics_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(conid) LIKE '%contact_click%'
  ) THEN
    RAISE EXCEPTION '2025: store_analytics_events.event_type CHECK does not admit contact_click';
  END IF;
END $$;

COMMENT ON CONSTRAINT store_analytics_events_event_type_check ON public.store_analytics_events IS 'Storefront funnel event enum; contact_click (2025) carries its channel in metadata JSONB — the API whitelist is the validation boundary, this CHECK is the backstop.';
