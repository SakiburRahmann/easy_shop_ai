-- ============================================================================
-- 2004_query_path_indexes.sql
-- PRD §5.3: "Design database schemas with proper foreign keys, constraints,
-- and indexes on all high-traffic query paths."
--
-- Gap: the Product Detail Page route resolves products by BARE SLUG —
-- apps/api/src/routes/marketplace.ts does `q.eq('slug', idOrSlug)` whenever the
-- path segment is not a UUID. The only uniqueness on products.slug is
-- UNIQUE(store_id, slug), whose leading column (store_id) cannot serve a
-- bare-slug lookup, so every PDP hit degenerates to a sequential scan as the
-- catalog grows. Stores already have idx_stores_slug for the same pattern.
--
-- Cheap, additive, and safe under concurrent traffic (CONCURRENTLY is not
-- needed at seed scale; IF NOT EXISTS keeps re-runs idempotent).
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products(slug);

-- ANALYZE refreshes planner statistics so the new index is picked up
-- immediately instead of waiting for autovacuum.
ANALYZE public.products;
