import {
  buildRouteSeoMetadata,
  canonicalizeSearchQueryParams,
  isFacetedSearchQuery,
  resolveSearchAssetCandidates,
} from '../src/lib/pages-routing';
import { withRouteSocialMeta } from '../src/lib/serving-seo';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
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
 * Exact-route Pages Function for /search (file-based routing: functions/search.ts
 * intercepts ONLY /search, never /search/<other>).
 *
 * Social meta (2026-12-08 SEO audit, maintainer cycle 8): the static shell baked
 * correct per-route <title>/<meta description> but still carried the root
 * layout's HOMEPAGE og and twitter meta tags (generic title + og:url of the bare
 * origin) — what every non-JS social/preview crawler saw. Both the clean URL
 * and faceted variants now get a per-route og/twitter set with og:url=/search
 * (matching the canonical convention: faceted variants canonicalize to /search).
 *
 * Query-param variants of the search page are infinite URL space (q, category,
 * price, rating, sort, page...): they ship `robots: noindex, follow` while the
 * canonical stays /search, so crawlers keep following result links without
 * indexing one URL per filter combination (2026-12-08 SEO audit, maintainer).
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

  // Legacy `?query=` alias (baseline F4): every internal generator uses `q=`,
  // but external links can still arrive with `query=`. 308 them onto the
  // canonical form (all other facets preserved, `q` wins when both exist)
  // instead of silently rendering the unfiltered catalog. GET and HEAD both
  // redirect; a 308 has no body by definition for HEAD.
  const canonicalQuery = canonicalizeSearchQueryParams(url.searchParams);
  if (canonicalQuery !== null) {
    return new Response(null, {
      status: 308,
      headers: { location: `/search?${canonicalQuery}` },
    });
  }

  const assetRes = await fetchFirstAsset(env, url.origin, resolveSearchAssetCandidates());
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  const meta = buildRouteSeoMetadata({ route: 'search', siteOrigin: url.origin });

  // Faceted variant: remove the shell's robots meta, append noindex, follow,
  // on top of the per-route social meta (chained HTMLRewriter passes).
  if (isFacetedSearchQuery(url.searchParams)) {
    const withSocial = withRouteSocialMeta(
      new Response(assetRes.body, { status: 200, headers }),
      meta
    );
    return new HTMLRewriter()
      .on('meta[name="robots"]', {
        element(el) {
          el.remove();
        },
      })
      .on('head', {
        element(el) {
          el.append('<meta name="robots" content="noindex, follow" />', { html: true });
        },
      })
      .transform(withSocial);
  }

  // Clean /search: per-route social meta (og:url=/search, canonical stays /search).
  return withRouteSocialMeta(new Response(assetRes.body, { status: 200, headers }), meta);
};
