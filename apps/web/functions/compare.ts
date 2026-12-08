import { buildRouteSeoMetadata, resolveStaticAssetCandidates } from '../src/lib/pages-routing';
import { fetchFirstAsset, withRouteSocialMeta } from '../src/lib/serving-seo';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

/**
 * Exact-route Pages Function for /compare (file-based routing: intercepts ONLY
 * /compare). 2026-12-08 SEO audit (maintainer cycle 8): the shell baked correct
 * per-route <title>/<meta description> but carried the root layout's HOMEPAGE
 * og and twitter meta tags — a /compare share link previewed as the generic
 * homepage on every social/preview crawler. Replace og/twitter remove-then-append
 * with the per-route set (og:url=/compare, canonical agrees); title/description/
 * canonical untouched. No API dependency — the metadata is static, so unlike
 * stores.ts there is no fail-open path here: the rewrite always applies.
 *
 * P0 incident fix (2026-12-08): this file originally CALLED fetchFirstAsset()
 * without importing or defining it. The Pages Functions esbuild bundle leaves
 * such a call site as a free identifier, so the worker threw ReferenceError at
 * runtime (Cloudflare error 1101) and /compare returned HTTP 500 from deploy
 * 3f65a22 until this fix. The functions directory is now type-checked via the
 * web tsconfig include, so an undefined identifier can no longer reach production.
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
  const assetRes = await fetchFirstAsset(env, url.origin, resolveStaticAssetCandidates('compare'));
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return withRouteSocialMeta(
    new Response(assetRes.body, { status: 200, headers }),
    buildRouteSeoMetadata({ route: 'compare', siteOrigin: url.origin })
  );
};
