-- 2011: trigram typo-tolerance fallback for /search/suggest
--
-- The suggest route (apps/api/src/routes/marketplace.ts GET /search/suggest)
-- matched by case-insensitive substring only, so a single-character typo
-- dead-ended autocomplete: "hedphones" returned an empty dropdown while
-- "headphones" returned the right product. Established marketplaces never
-- dead-end autocomplete (Amazon's "did you mean" is the canonical pattern).
--
-- This RPC is the zero-exact-hits fallback the route calls:
--   word_similarity(query, title) matches the query against the best-matching
--   WORD of each title, so a one-character typo still scores high
--   (validated live: word_similarity('hedphones', 'SonicPro ANC Wireless
--   Headphones') = 0.615; unrelated titles ~0.2-0.47). Threshold 0.5.
--
-- Only products/stores that pass the same visibility rules as the exact pass
-- (product + store both active) are returned, sales-ranked, capped. The
-- function lives in the API schema PostgREST already exposes; returns a
-- compact suggestion projection (id, slug, title, brand, price, image,
-- store name/slug for products; id, slug, name, tagline, logo, count for
-- stores) so the route maps rows 1:1 into its existing response shape.
--
-- pg_trgm is already installed (0002 created the extension for the semantic
-- search stack); the fallback adds no new dependency.

CREATE OR REPLACE FUNCTION public.suggest_trgm_fallback(
  p_query text,
  p_limit integer DEFAULT 6
)
RETURNS TABLE (
  kind text,
  id uuid,
  slug text,
  title text,
  brand text,
  price_cents bigint,
  image text,
  store_name text,
  store_slug text,
  sales_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
(
  SELECT
    'product'::text,
    p.id,
    p.slug,
    p.title,
    COALESCE(p.brand, ''),
    p.price_cents,
    COALESCE(p.images->>0, ''),
    s.name,
    s.slug,
    p.sales_count
  FROM public.products p
  JOIN public.stores s ON s.id = p.store_id
  WHERE p.status = 'active'
    AND s.status = 'active'
    AND word_similarity(p_query, p.title) > 0.5
  ORDER BY p.sales_count DESC
  LIMIT p_limit
)

  UNION ALL

(
  SELECT
    'store'::text,
    st.id,
    st.slug,
    st.name,
    COALESCE(st.tagline, ''),
    0,
    COALESCE(st.logo_url, ''),
    st.name,
    st.slug,
    st.sales_count
  FROM public.stores st
  WHERE st.status = 'active'
    AND word_similarity(p_query, st.name) > 0.5
  ORDER BY st.sales_count DESC
  LIMIT p_limit
);
$$;

GRANT EXECUTE ON FUNCTION public.suggest_trgm_fallback(text, integer) TO service_role;
