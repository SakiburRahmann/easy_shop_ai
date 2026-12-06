import { resolvePagesApiOrigin } from '../src/lib/pages-routing';
import {
  buildSitemapXml,
  type SitemapProductEntry,
  type SitemapStoreEntry,
} from '../src/lib/pages-sitemap';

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
  let stores: SitemapStoreEntry[] = [];
  let products: SitemapProductEntry[] = [];

  try {
    const [storesRes, productsRes] = await Promise.all([
      fetch(`${apiOrigin}/api/v1/stores?limit=100`),
      fetch(`${apiOrigin}/api/v1/products?limit=100`),
    ]);

    if (storesRes.ok) {
      const payload = (await storesRes.json()) as { data?: SitemapStoreEntry[] };
      if (Array.isArray(payload?.data)) stores = payload.data;
    }
    if (productsRes.ok) {
      const payload = (await productsRes.json()) as { data?: SitemapProductEntry[] };
      if (Array.isArray(payload?.data)) products = payload.data;
    }
  } catch {
    // Fall back gracefully to static public routes if upstream API is unreachable
  }

  const xml = buildSitemapXml({
    siteOrigin: url.origin,
    stores,
    products,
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
