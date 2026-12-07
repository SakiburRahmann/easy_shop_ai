import {
  isFacetedSearchQuery,
  resolveSearchAssetCandidates,
} from '../src/lib/pages-routing';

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
 * Query-param variants of the search page are infinite URL space (q, category,
 * price, rating, sort, page...): they ship `robots: noindex, follow` while the
 * canonical stays /search, so crawlers keep following result links without
 * indexing one URL per filter combination. The clean /search URL passes the
 * asset through UNTOUCHED (no HTMLRewriter pass, zero rewrite overhead) —
 * verified gap: production served `index, follow` for faceted variants
 * (2026-12-08 SEO audit, maintainer).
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
  const assetRes = await fetchFirstAsset(env, url.origin, resolveSearchAssetCandidates());
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  // Clean /search: passthrough.
  if (!isFacetedSearchQuery(url.searchParams)) {
    return new Response(assetRes.body, { status: 200, headers });
  }

  // Faceted variant: remove the shell's robots meta, append noindex, follow.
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
    .transform(new Response(assetRes.body, { status: 200, headers }));
};
