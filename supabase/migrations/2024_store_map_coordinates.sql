-- 2024_store_map_coordinates.sql
--
-- Completion slice of the owner directive 2026-12-20 09:28Z business-info
-- bullet ("Business info: map, opening hours, phone and social links").
-- PR #502 (2023) shipped the NAP block — address / phone / hours / socials —
-- with the map served as an open-in-maps LINK. This migration adds the
-- geographic pin so the block can render a real map (OpenStreetMap embed,
-- seller opt-in) and so the storefront JSON-LD can carry schema.org
-- GeoCoordinates — the structured-data advantage the same directive asks for
-- ("clean structured data on every page is a real advantage").
--
-- NULL = no pin: the embed and the geo node are omitted — the platform never
-- fabricates a location (the honesty rule of 2022/2023 unchanged). The map
-- renders only when BOTH coordinates are set; an address without coordinates
-- keeps the #502 behavior (open-in-maps link) exactly as shipped.
--
-- Consumers (additive, app-code validated — no DB CHECK; the API boundary is
-- the validation boundary, ARCH-02 rule):
-- - PATCH /seller/stores/:id via UpdateStoreSchema (addressLat/addressLng,
--   WGS-84 bounds, null clears).
-- - mapStoreRow flows both to StoreDTO.
-- - Storefront footer business-info block: OSM embed iframe above the NAP
--   grid (frame-src gains https://www.openstreetmap.org — the CSP already
--   frames youtube-nocookie/vimeo embeds; OSM is the no-key, no-tracking
--   choice).
-- - JSON-LD Store node gains GeoCoordinates (plus telephone / PostalAddress /
--   OpeningHoursSpecification from the #502 fields — only seller-configured
--   fields flow in; omit, never invent).
--
-- Idempotent: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_lat DOUBLE PRECISION;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS address_lng DOUBLE PRECISION;

COMMENT ON COLUMN public.stores.address_lat IS 'WGS-84 latitude for the business-info map embed and JSON-LD geo; map renders only when lat AND lng are both set; NULL = no pin.';
COMMENT ON COLUMN public.stores.address_lng IS 'WGS-84 longitude for the business-info map embed and JSON-LD geo; map renders only when lat AND lng are both set; NULL = no pin.';
