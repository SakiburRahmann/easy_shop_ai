import { resolvePagesApiOrigin } from '../src/lib/pages-routing';
import {
  buildSitemapXml,
  type SitemapPostEntry,
  type SitemapProductEntry,
  type SitemapStoreEntry,
} from '../src/lib/pages-sitemap';
import { fetchSitemapCollections } from '../src/lib/seo-sitemap';

interface Env {
  API_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}) => {
  const { request, env, next } = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return next();
  }

  const url = new URL(request.url);
  const apiOrigin = resolvePagesApiOrigin(env);

  // Enrichment via the shared SEO library: paginated top-300 best-selling
  // products + top-100 stores, slug sanitization, 10s timeout, graceful
  // degradation to core routes only. (The previous inline fetch was capped
  // at a single 100-row page and silently truncated a growing catalog.)
  const collections = await fetchSitemapCollections(fetch, apiOrigin);

  // pages-sitemap expects {slug, updatedAt}; the API list payloads expose
  // createdAt. Map before assembling — same field semantics.
  const stores: SitemapStoreEntry[] = (collections?.stores ?? []).map((s) => ({
    slug: s.slug ?? null,
    updatedAt: s.createdAt ?? null,
  }));
  const products: SitemapProductEntry[] = (collections?.products ?? []).map((p) => ({
    slug: p.slug ?? null,
    updatedAt: p.createdAt ?? null,
  }));
  const posts: SitemapPostEntry[] = (collections?.posts ?? []).map((p) => ({
    storeSlug: p.storeSlug ?? null,
    postSlug: p.postSlug ?? null,
    updatedAt: p.updatedAt ?? null,
  }));

  const xml = buildSitemapXml({
    siteOrigin: url.origin,
    stores,
    products,
    posts,
  });

  const headers = new Headers({
    'content-type': 'application/xml; charset=utf-8',
    'cache-control': 'public, max-age=300, stale-while-revalidate=600',
  });

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }
  return new Response(xml, { status: 200, headers });
};
