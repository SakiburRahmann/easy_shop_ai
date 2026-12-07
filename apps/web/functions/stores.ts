import {
  buildStoresDirectoryJsonLd,
  resolvePagesApiOrigin,
  resolveStaticAssetCandidates,
  type StoresDirectorySeoStore,
} from '../src/lib/pages-routing';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
  API_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
}

async function fetchFirstAsset(env: Env, origin: string, paths: string[]): Promise<Response> {
  for (const p of paths) {
    const res = await env.ASSETS.fetch(new Request(new URL(p, origin)));
    if (res.status >= 200 && res.status < 300) {
      return res;
    }
  }
  return env.ASSETS.fetch(new Request(new URL('/index.html', origin)));
}

/**
 * Exact-route Pages Function for /stores (file-based routing: functions/stores.ts
 * intercepts ONLY /stores, never /stores/<other>).
 *
 * Clean /stores: injects a schema.org/ItemList JSON-LD block built from the
 * SAME API payload the client directory fetches (featured sort, limit 24,
 * page 1) so crawlers that do not execute JS see the actual directory
 * contents — store names, canonical /store/<slug> URLs, ratings — instead of
 * a bare static shell (2026-12-08 SEO audit; completes the #224/#225
 * serving-layer story, upgrades #221's client-only block to the serving
 * layer). The injected script carries id="easyshop-jsonld-stores": the
 * client hook (useSeoHead) finds and REPLACES it on hydration, so exactly
 * one ItemList block exists at all times and SPA filter changes keep
 * updating the block exactly as #221 designed.
 *
 * Faceted variants (/stores?categoryId=...&q=...): passthrough UNTOUCHED —
 * the canonical intentionally stays /stores (static metadata) and the client
 * renders the block for the CURRENT filtered set; a server block describing
 * the default directory would go stale/mismatched against filtered content.
 *
 * Any API failure (5xx, bad payload, timeout) fails OPEN: the static asset
 * passes through untouched — a missing structured-data block never breaks
 * the page itself.
 */
export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return context.next();
  }

  const url = new URL(request.url);
  const assetRes = await fetchFirstAsset(env, url.origin, resolveStaticAssetCandidates('stores'));
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  // Faceted variant: passthrough (client renders the filtered block).
  const isFaceted = url.searchParams.keys().next().done !== true;
  if (isFaceted) {
    return new Response(assetRes.body, { status: 200, headers });
  }

  let jsonLd: string | null = null;
  try {
    const apiOrigin = resolvePagesApiOrigin(env);
    const apiRes = await fetch(
      `${apiOrigin}/api/v1/stores?sort=featured&page=1&limit=24`
    );
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as {
        ok?: boolean;
        data?: StoresDirectorySeoStore[];
        meta?: { total?: number };
      };
      const stores = Array.isArray(payload?.data) ? payload.data : [];
      if (payload?.ok !== false && stores.length > 0) {
        jsonLd = buildStoresDirectoryJsonLd({
          stores,
          total: typeof payload.meta?.total === 'number' ? payload.meta.total : null,
          origin: url.origin,
        });
      }
    }
  } catch {
    // Fail open: no block, static asset passes through untouched.
  }

  if (!jsonLd) {
    return new Response(assetRes.body, { status: 200, headers });
  }

  return new HTMLRewriter()
    .on('head', {
      element(el) {
        el.append(
          `<script type="application/ld+json" id="easyshop-jsonld-stores">${jsonLd}</script>`,
          { html: true }
        );
      },
    })
    .transform(new Response(assetRes.body, { status: 200, headers }));
};
