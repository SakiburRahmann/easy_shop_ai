-- Semantic Search (pgvector 1024-dim for @cf/baai/bge-m3) + Trigram Typo Tolerance
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS embedding VECTOR(1024);

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS embedding VECTOR(1024);

CREATE INDEX IF NOT EXISTS idx_products_title_trgm ON public.products USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stores_name_trgm ON public.stores USING GIN (name gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.match_products_semantic(
  query_embedding VECTOR(1024),
  match_limit INTEGER DEFAULT 12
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
  WHERE p.status = 'active' AND p.embedding IS NOT NULL
  ORDER BY p.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_limit, 1), 50);
$$;

CREATE OR REPLACE FUNCTION public.match_stores_semantic(
  query_embedding VECTOR(1024),
  match_limit INTEGER DEFAULT 12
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
  WHERE s.status = 'active' AND s.embedding IS NOT NULL
  ORDER BY s.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_limit, 1), 50);
$$;
