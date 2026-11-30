-- EasyShopAI — seller-authored studio site documents
--
-- Merges the Mercato Studio builder onto the multi-tenant platform: a shop now
-- owns ONE editable site document (pages → ordered sections → elements) in
-- `shops.site`, exactly like Shopify JSON templates but with a real section
-- editor. Commerce is unchanged: catalog sections read the live `products`
-- table, and checkout still goes through `POST /s/:slug/orders`.
--
-- Nullable on purpose: shops that have not opened the studio keep rendering
-- their house theme preset (`storefront` / `template_id`). Reads are validated
-- with `siteDocumentSchema` and repaired server-side, so a malformed row can
-- never break a storefront.

alter table public.shops
  add column if not exists site jsonb;

comment on column public.shops.site is
  'Seller-authored SiteDocument (pages, sections, elements, tokens). Null = render the theme preset.';

-- Cheap guardrail: the document is always a JSON object, never an array/scalar.
alter table public.shops drop constraint if exists shops_site_object_check;
alter table public.shops
  add constraint shops_site_object_check
  check (site is null or jsonb_typeof(site) = 'object');
