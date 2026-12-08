import {
  buildRouteSeoMetadata,
  buildStoresDirectoryJsonLd,
  resolvePagesApiOrigin,
  resolveStaticAssetCandidates,
  type StoresDirectorySeoStore,
} from '../src/lib/pages-routing';
import { withRouteSocialMeta } from '../src/lib/serving-seo';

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
 * Clean /stores ships TWO serving-layer upgrades, both invisible to JS browsers
 * (the client hook takes over on hydration):
 * 1. Social meta (2026-12-08 SEO audit, maintainer cycle 8): the shell carried the
 *    root layout's HOMEPAGE og and twitter meta tags — generic title/description and
 *    og:url of the bare origin — so every non-JS social/preview crawler saw the
 *    homepage identity on a /stores share. The static <title>/<meta
 *    description> are already per-route correct and stay untouched; og/twitter
 *    are replaced remove-then-append with og:url=/stores (canonical agrees).
 *    Applied UNCONDITIONALLY on the clean URL: this data is static, it must not
 *    depend on the API call staying healthy.
 * 2. schema.org/ItemList JSON-LD built from the SAME API payload the client
 *    directory fetches (featured sort, limit 24, page 1) so crawlers that do
 *    not execute JS see the actual directory contents — store names, canonical
 *    /store/<slug> URLs, ratings (#229). The injected script carries
 *    id="easyshop-jsonld-stores": the client hook (useSeoHead) finds and
 *    REPLACES it on hydration, so exactly one ItemList block exists at all
 *    times (#221's SPA behavior unchanged). This part FAILS OPEN: any API
 *    failure (5xx, bad payload, timeout) ships the page without the block,
 *    never breaks the page itself.
 *
 * Faceted variants (/stores?categoryId=...&q=...): passthrough UNTOUCHED —
 * the canonical intentionally stays /stores (static metadata) and the client
 * renders the block for the CURRENT filtered set; a server block describing
 * the default directory would go stale/mismatched against filtered content.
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
    // Fail open: no block, static asset still ships (with social meta below).
  }

  // Pass 1 (always): per-route og/twitter metadata, og:url=/stores.
  const withSocial = withRouteSocialMeta(
    new Response(assetRes.body, { status: 200, headers }),
    buildRouteSeoMetadata({ route: 'stores', siteOrigin: url.origin })
  );

  // Pass 2 (conditional): ItemList JSON-LD, only when the API gave us data.
  if (!jsonLd) {
    return withSocial;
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
    .transform(withSocial);
};
