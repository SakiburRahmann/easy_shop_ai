-- 2023_store_business_info.sql
--
-- Owner directive 2026-12-20 09:28Z (seller-website essentials), slice 3 of
-- the OWNER-BIZSITE-PARITY board row: "Business info: map, opening hours,
-- phone and social links." After slices 1-2 (#485 WhatsApp/Messenger,
-- #499 cookie consent) this was the last big unclaimed residual — verified
-- zero repo support: no display phone, no address, no hours, no social
-- links anywhere in stores columns, UpdateStoreSchema, the seller UI, the
-- storefront render, or the JSON-LD.
--
-- CHANGE: five nullable store-level business-info fields (NULL = not
-- configured — the platform never fabricates business data, the #482/#485
-- anti-slop honesty rule):
-- - contact_phone   public display phone, E.164 (JSON-LD telephone; tel: link)
-- - address_line    street address line ("House 12, Road 5, Dhanmondi")
-- - address_city    city / locality ("Dhaka")      (JSON-LD addressLocality)
-- - address_country country name ("Bangladesh")     (JSON-LD addressCountry)
-- - opening_hours   JSONB array [{day,open,close}] up to 7 unique days;
--                   day: mon|tue|wed|thu|fri|sat|sun, open/close "HH:MM"
--                   00:00-23:59, open < close (no overnight spans — a seller
--                   open past midnight models it as two normal-day rows,
--                   matching how Google Business Profile renders simple hours)
-- - social_links    JSONB object, fixed keys instagram/facebook/tiktok/x/
--                   twitter/youtube/linkedin -> https profile URL on the
--                   platform's own host (allowlist enforced at the API
--                   boundary, never stored from arbitrary input)
--
-- Consumers (additive, app-code validated — no DB CHECK so formats can
-- evolve without a migration; the API boundary is the validation boundary,
-- ARCH-02 rule):
-- - PATCH /seller/stores/:id via UpdateStoreSchema (contactPhone strict
--   E.164; address lines capped; openingHours structural refine; socialLinks
--   per-platform host allowlist; null clears — nullable-optional ARCH-05
--   pattern: omit = unchanged, null = clear).
-- - mapStoreRow flows to StoreDTO; GET /stores/:slug (storefront payload)
--   selects '*' so the footer business-info block renders with no extra query.
-- - Storefront footer (StorefrontRenderer): address + "View on map" link
--   (https://www.google.com/maps/search/?api=1&query=<urlencoded> — the
--   official universal Maps URL format, navigation-only so the csp-coverage
--   test pins it in IGNORED_HOSTS; no frame embed, no CSP widening),
--   tel: link, human-grouped opening hours ("Mon–Fri 09:00–18:00"),
--   social icon links (rel="noopener noreferrer", aria-labelled).
-- - buildStoreJsonLd: PostalAddress + telephone + openingHoursSpecification
--   (schema.org day URLs) + sameAs[] — structured data the owner explicitly
--   asked for ("clean structured data on every page is a real advantage").
--
-- RLS: columns live on stores — the existing store policies (public read of
-- active stores, owner/admin write) already gate them; no policy change.
-- PII note: sellers publish their own business contact data to their own
-- public storefront — that is the data's purpose, not scope creep.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_line TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_city TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_country TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS opening_hours JSONB;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS social_links JSONB;

COMMENT ON COLUMN public.stores.contact_phone IS 'Public business phone in E.164 (leading +, 7-15 digits); NULL = not published.';
COMMENT ON COLUMN public.stores.address_line IS 'Public street address line; with address_city/address_country powers the storefront business-info block, the Maps link and JSON-LD PostalAddress; NULL = not published.';
COMMENT ON COLUMN public.stores.address_city IS 'Public city / locality; NULL = not published.';
COMMENT ON COLUMN public.stores.address_country IS 'Public country name; NULL = not published.';
COMMENT ON COLUMN public.stores.opening_hours IS 'JSONB array of {day: mon..sun, open: HH:MM, close: HH:MM}, max 7 unique days, open < close; NULL = not published.';
COMMENT ON COLUMN public.stores.social_links IS 'JSONB object {instagram|facebook|tiktok|x|twitter|youtube|linkedin: https profile URL on that platform host}; NULL = none published.';

-- Guard: fail the migration (and the CI scratch replay) if any column is
-- missing after this file runs, so a silently skipped ALTER can never ship.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'stores'
                   AND column_name = 'contact_phone') THEN
    RAISE EXCEPTION '2023: stores.contact_phone missing after migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'stores'
                   AND column_name = 'opening_hours') THEN
    RAISE EXCEPTION '2023: stores.opening_hours missing after migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'stores'
                   AND column_name = 'social_links') THEN
    RAISE EXCEPTION '2023: stores.social_links missing after migration';
  END IF;
END $$;
