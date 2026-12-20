-- 2023_store_business_info.sql
--
-- Owner directive 2026-12-20 09:28Z ("implement the things what are not
-- implemented" — the seller-website essentials list), business-info bullet:
-- "Business info: map, opening hours, phone and social links." ZERO support
-- on main before this migration (rg apps/web apps/api packages/shared
-- supabase: zero matches for opening hours / social links / address).
--
-- CHANGE: four nullable store-level business-info fields. NULL / absent =
-- not configured — the platform never fabricates business info (anti-slop
-- honesty rule, same class as 2022_store_contact_channels / #463 / #471:
-- renderers never invent content).
--
-- Consumers (additive, app-code validated — no DB CHECK so shapes can evolve
-- without a migration; the API boundary is the validation boundary, ARCH-02
-- rule):
-- - PATCH /seller/stores/:id via UpdateStoreSchema:
--   addressText free text <= 280 chars; phone strict E.164 (same regex as
--   whatsappPhone — it feeds a tel: link); openingHours JSONB array capped
--   7 rows {day 0-6 (0=Sunday), closed boolean, open/close HH:MM when open,
--   close strictly after open, no duplicate days}; socialLinks JSONB array
--   capped 6 rows {platform enum, https-only url, no duplicate platforms}.
--   Nullable-optional per the ARCH-05 pattern: omit = unchanged, null = clear.
-- - mapStoreRow flows all four to StoreDTO; GET /stores/:slug (storefront
--   payload) selects '*' so the footer business-info block renders with no
--   extra query.
-- - Storefront footer block (web): address + "Open in Maps" LINK (a
--   user-initiated navigation, not a third-party iframe — CSP and the #499
--   consent discipline stay untouched), tel: phone link, opening-hours list,
--   social profile links.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_text TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS opening_hours JSONB;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS social_links JSONB;

COMMENT ON COLUMN public.stores.address_text IS 'Seller business address as free text (<= 280 chars); NULL = no address block.';
COMMENT ON COLUMN public.stores.phone IS 'Seller public phone in E.164 (leading +, 7-15 digits); NULL = no phone line. Distinct from whatsapp_phone (chat channel), this is the listed business number.';
COMMENT ON COLUMN public.stores.opening_hours IS 'JSONB array of up to 7 rows {day 0-6 (0=Sunday), closed, open, close}; shape validated app-side by UpdateStoreSchema; NULL = no hours block.';
COMMENT ON COLUMN public.stores.social_links IS 'JSONB array of up to 6 rows {platform enum, https url}; shape validated app-side by UpdateStoreSchema; NULL = no social links.';
