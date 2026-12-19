-- 2018_product_size_guide
-- Owner directive (c)/(d) residual (12-18 18:57Z): seller templates/PDPs must
-- carry the features an ecommerce business actually needs. The size chart is
-- the canonical apparel/footwear conversion feature (built into every Shopify
-- apparel theme; rendered inline on Amazon PDPs) and is genuinely missing
-- platform-wide.
--
-- The column stays a dumb nullable JSONB: shape + caps + row/column matching
-- are enforced at the API boundary by shared SizeGuideSchema (zod), and every
-- seller-authored string is sanitizeText'd before persistence (ARCH-02 rule:
-- validation boundary is the sanitization boundary). No DB CHECK — a CHECK
-- here would freeze the shape into the schema and break old rows if the
-- payload evolves; existing rows have no size_guide and keep rendering the
-- PDP exactly as before (absent = no "Size guide" affordance, zero UI drift).
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS size_guide JSONB;

COMMENT ON COLUMN public.products.size_guide IS
  'Optional seller-authored size chart {unit, note?, columns[], rows[{label, cells[]}]} — validated by shared SizeGuideSchema at the API layer; null when absent';
