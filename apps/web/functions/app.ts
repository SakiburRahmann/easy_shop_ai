import { buildRouteSeoMetadata, resolveStaticAssetCandidates } from '../src/lib/pages-routing';
import { fetchFirstAsset, withRouteSocialMeta } from '../src/lib/serving-seo';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

/**
 * Exact-route Pages Function for /app (file-based routing: intercepts ONLY
 * /app). 2026-12-08 SEO audit (maintainer cycle 8): the app-download page — the
 * single most share-worthy Lane 3 URL (it is the QR/landing target for the
 * Android APK) — previewed as the generic homepage on every social/preview
 * crawler because the shell carried the root layout's homepage og and twitter meta
 * tags. Replace og/twitter remove-then-append with the per-route set
 * (og:url=/app, canonical agrees); title/description/canonical untouched.
 * No API dependency — the rewrite always applies.
 *
 * P0 incident fix (2026-12-08): same root cause as functions/compare.ts — the
 * original file called fetchFirstAsset() without importing it, which esbuild
 * emitted as a free identifier (ReferenceError -> Cloudflare 1101 -> HTTP 500)
 * from deploy 3f65a22. Now uses the shared helper exported by serving-seo.ts
 * (the same one servePrivateAsset uses), which the bundler inlines properly.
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
  const assetRes = await fetchFirstAsset(env, url.origin, resolveStaticAssetCandidates('app'));
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return withRouteSocialMeta(
    new Response(assetRes.body, { status: 200, headers }),
    buildRouteSeoMetadata({ route: 'app', siteOrigin: url.origin })
  );
};
