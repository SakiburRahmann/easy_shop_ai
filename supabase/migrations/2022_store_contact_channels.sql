-- 2022_store_contact_channels.sql
--
-- Owner directive 2026-12-20 09:28Z ("implement the things what are not
-- implemented" — the seller-website essentials list): the "Contact and lead
-- forms that notify the owner" half already ships (lead_contact_form section
-- + POST /stores/:slug/leads inserting an owner notification), but the other
-- half of that bullet — "plus a WhatsApp or Messenger button" — had ZERO
-- support: no column, no config surface, no storefront render anywhere
-- (rg apps/web apps/api packages/shared supabase: zero matches).
--
-- CHANGE: two nullable store-level contact channels. NULL = channel off —
-- the platform never fabricates a contact method; buttons render only when
-- the seller actually configured one (anti-slop honesty rule, same class as
-- #463/#471: renderers never invent content).
--
-- Consumers (additive, app-code validated — no DB CHECK so formats can
-- evolve without a migration; the API boundary is the validation boundary,
-- ARCH-02 rule):
-- - PATCH /seller/stores/:id via UpdateStoreSchema (whatsappPhone strict
--   E.164 ^\+[1-9]\d{6,14}$; messengerUsername ^[A-Za-z0-9.\-]{5,50}$;
--   null clears).
-- - mapStoreRow flows both to StoreDTO; GET /stores/:slug (storefront
--   payload) selects '*' so the storefront float buttons render with no
--   extra query.
-- - Web deep links: https://wa.me/<digits>?text=<greeting> (prefilled
--   greeting naming the store, the Shopify chat-widget prefill pattern) and
--   https://m.me/<username>.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS whatsapp_phone TEXT;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS messenger_username TEXT;

COMMENT ON COLUMN public.stores.whatsapp_phone IS 'Seller WhatsApp contact number in E.164 (leading +, 7-15 digits); NULL = no WhatsApp button.';
COMMENT ON COLUMN public.stores.messenger_username IS 'Seller Facebook Messenger username (m.me handle, 5-50 chars); NULL = no Messenger button.';
