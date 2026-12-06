-- Semantic search: facet-aware matching + service-side embedding writes.
--
-- 0002 introduced `match_products_semantic` / `match_stores_semantic`, but the
-- signatures only accepted an embedding, so semantic results could not respect
-- the facet filters the marketplace search already guarantees (category,
-- subcategory, price range). These replacements add optional facet parameters
-- and keep the same column contracts, so callers that pass only the embedding
-- keep working unchanged.
--
-- The `set_*_embedding` helpers exist because PostgREST cannot cast a JSON
-- array into `vector`; the backfill script sends the vector as text and these
-- SECURITY DEFINER functions cast it. They are revoked from PUBLIC and granted
-- to service_role only — embeddings are maintenance data, never user-writable.

-- 0002 shipped two-argument signatures; extending them in place would leave
-- BOTH overloads registered and PostgREST answers 300 Multiple Choices on
-- every RPC call, so the old signatures must be dropped explicitly.
DROP FUNCTION IF EXISTS public.match_products_semantic(VECTOR, INTEGER);
DROP FUNCTION IF EXISTS public.match_stores_semantic(VECTOR, INTEGER);

CREATE OR REPLACE FUNCTION public.match_products_semantic(
  query_embedding VECTOR(1024),
  match_limit INTEGER DEFAULT 12,
  p_category_id TEXT DEFAULT NULL,
  p_subcategory_id TEXT DEFAULT NULL,
  p_min_price INTEGER DEFAULT NULL,
  p_max_price INTEGER DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  store_id UUID,
  slug TEXT,
  title TEXT,
  price_cents INTEGER,
  category_id TEXT,
  subcategory_id TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.store_id,
    p.slug,
    p.title,
    p.price_cents,
    p.category_id,
    p.subcategory_id,
    1 - (p.embedding <=> query_embedding) AS similarity
  FROM public.products p
  WHERE p.status = 'active'
    AND p.embedding IS NOT NULL
    AND (p_category_id IS NULL OR p.category_id = p_category_id)
    AND (p_subcategory_id IS NULL OR p.subcategory_id = p_subcategory_id)
    AND (p_min_price IS NULL OR p.price_cents >= p_min_price)
    AND (p_max_price IS NULL OR p.price_cents <= p_max_price)
  ORDER BY p.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_limit, 1), 50);
$$;

CREATE OR REPLACE FUNCTION public.match_stores_semantic(
  query_embedding VECTOR(1024),
  match_limit INTEGER DEFAULT 12,
  p_category_id TEXT DEFAULT NULL,
  p_subcategory_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  category_id TEXT,
  subcategory_id TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id,
    s.slug,
    s.name,
    s.category_id,
    s.subcategory_id,
    1 - (s.embedding <=> query_embedding) AS similarity
  FROM public.stores s
  WHERE s.status = 'active'
    AND s.embedding IS NOT NULL
    AND (p_category_id IS NULL OR s.category_id = p_category_id)
    AND (p_subcategory_id IS NULL OR s.subcategory_id = p_subcategory_id)
  ORDER BY s.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_limit, 1), 50);
$$;

-- Maintenance-only writes (backfill script + future ingest hooks).
CREATE OR REPLACE FUNCTION public.set_product_embedding(
  p_id UUID,
  p_embedding TEXT
)
RETURNS VOID
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.products SET embedding = p_embedding::vector WHERE id = p_id;
$$;

CREATE OR REPLACE FUNCTION public.set_store_embedding(
  p_id UUID,
  p_embedding TEXT
)
RETURNS VOID
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.stores SET embedding = p_embedding::vector WHERE id = p_id;
$$;

REVOKE ALL ON FUNCTION public.set_product_embedding(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_store_embedding(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_product_embedding(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_store_embedding(UUID, TEXT) TO service_role;
