-- 2026_store_blog_posts.sql
--
-- requirement 2026-12-20 09:28Z ("implement the things what are not
-- implemented" — the seller-website essentials list), core-pages bullet:
-- "Core pages: home, about, contact, FAQ, blog or news, privacy policy and
-- terms." Home/about/contact/FAQ/policies shipped across #484/#499/#502/#504;
-- the blog-or-news page class is the LAST unclaimed residual of that
-- directive (left as the maintainer lane by #509's close and the #506 board
-- truth). ZERO support on main before this migration: rg apps/web apps/api
-- packages/shared supabase for blog/news/store_posts — zero matches.
--
-- CHANGE: the store_posts table. One row per seller-authored blog/news post.
-- Content is PLAIN TEXT (title/excerpt/body): every string is sanitizeText'd
-- at the API boundary and the storefront renders paragraphs — never raw HTML
-- — so the XSS surface is the empty set by construction (ARCH-02 rule: the
-- validation boundary is the sanitization boundary; same class as 2018's
-- size-guide decision). NO DB CHECK on text shapes so formats can evolve
-- without a migration; the API boundary (shared CreateStorePostSchema /
-- UpdateStorePostSchema) is the single validation point.
--
-- HONESTY CORE (anti-slop rule, same class as 2022/2023): a store with zero
-- published posts has NO blog — the storefront nav link, blog page and
-- sitemap entries only ever exist when real content exists. status='draft'
-- posts are invisible to everyone but the owning store (RLS + API both scope
-- it; the API runs service-role so it MUST filter explicitly, exactly like
-- products status='active' does).
--
-- published_at semantics (WordPress post_date convention): set once on the
-- FIRST draft->published transition, kept across unpublish/republish so the
-- public feed's datePublished never jumps. NULL = never published.
--
-- RLS (the 0001 storefront pattern):
-- - SELECT: published rows for everyone; the owning store's seller (and
--   super-admin) also sees drafts — the seller dashboard lists both states.
-- - INSERT/UPDATE/DELETE: store owner or super-admin only (stores join, the
--   websites_write_owner shape).
--
-- Idempotent: CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS /
-- DROP POLICY IF EXISTS before each CREATE POLICY (0001 convention).

CREATE TABLE IF NOT EXISTS public.store_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, slug)
);

COMMENT ON TABLE public.store_posts IS
  'Seller-authored blog/news posts (09:28Z directive core-pages residual). Plain text, sanitizeText-ed at the API boundary; status draft|published; published_at set on first publish and kept across republish.';

CREATE INDEX IF NOT EXISTS idx_store_posts_store_keyset
  ON public.store_posts(store_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_store_posts_published_feed
  ON public.store_posts(store_id, status, published_at DESC, id DESC);

DROP TRIGGER IF EXISTS trg_posts_updated_at ON public.store_posts;
CREATE TRIGGER trg_posts_updated_at
  BEFORE UPDATE ON public.store_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.store_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "posts_read_published_or_owner" ON public.store_posts;
CREATE POLICY "posts_read_published_or_owner" ON public.store_posts FOR SELECT
  USING (
    (status = 'published' AND published_at IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())
    )
  );

DROP POLICY IF EXISTS "posts_write_owner" ON public.store_posts;
CREATE POLICY "posts_write_owner" ON public.store_posts FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));
