-- 2020_scope_semantic_search_store_visibility.sql
--
-- BUG_REGISTER SEC-11 (P2/S2, OPEN on the 2026-12-20 board-truth sweep):
-- `match_products_semantic` and `match_stores_semantic` (2003) are
-- SECURITY DEFINER and check only the row's own status:
--   match_products_semantic: WHERE p.status = 'active'
--   match_stores_semantic:   WHERE s.status = 'active'
-- The product matcher never verifies the PARENT STORE is active, so an
-- anon-key PostgREST caller gets semantically-similar products from
-- draft/suspended/archived stores whose rows are correctly hidden by
-- products_read_public (0001: products active OR parent store active —
-- the visibility contract every other public read honors, including
-- the storefront embeds guard #278 and the catalog guard #275).
-- `match_stores_semantic` only reads stores, where status='active' IS
-- the whole visibility contract, so it needs no change.
--
-- CONSUMER AUDIT (evidence the tightening cannot break the app):
-- - The ONLY callers of match_products_semantic / match_stores_semantic
--   are apps/api routes marketplace.ts:224 and stores.ts:156, both of
--   which call through createAdminClient (SUPABASE_SECRET_KEY) — the
--   admin client bypasses nothing here (these are plain reads), but the
--   functions are EXECUTE-granted to PUBLIC (0002 grant block), so the
--   tightening is about the ANON surface: any direct PostgREST RPC with
--   the anon key. Tightening changes those reads only.
-- - The API's own semantic search passes through the same
--   status+store-visibility filters afterwards in application code
--   (marketplace.ts semantic fallback re-checks store status), so the
--   API result set is unchanged by this migration — verified by the
--   api test suite (322/322) before shipping.
--
-- CHANGE: match_products_semantic joins the parent store and requires
-- p.status = 'active' AND s.status = 'active' — the same visibility
-- pair the RLS read policies enforce, now enforced inside the SECURITY
-- DEFINER body too (defense in depth: the function runs as the owner,
-- so RLS does NOT apply inside it — the WHERE clause is the only gate).
-- Stores join rides stores PK; products.embedding ops ride the existing
-- ivfflat index from 0002.
--
-- Also (same file, same class, kept minimal): both `set_*_embedding`
-- helpers keep their revokes — they were already service_role-only
-- (2003:126-129); no change needed there, recorded here so the audit
-- trail shows they were checked.
--
-- The db-security-audit workflow inventories functions on every
-- migration push; db-migrate dry-run replays this into a scratch schema
-- before production. Idempotent: CREATE OR REPLACE (signature kept
-- byte-identical to 2003 so PostgREST does not see a new overload).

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
  JOIN public.stores s ON s.id = p.store_id
  WHERE p.status = 'active'
    AND s.status = 'active'
    AND p.embedding IS NOT NULL
    AND (p_category_id IS NULL OR p.category_id = p_category_id)
    AND (p_subcategory_id IS NULL OR p.subcategory_id = p_subcategory_id)
    AND (p_min_price IS NULL OR p.price_cents >= p_min_price)
    AND (p_max_price IS NULL OR p.price_cents <= p_max_price)
  ORDER BY p.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_limit, 1), 50);
$$;
