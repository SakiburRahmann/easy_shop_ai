import { normalizeSegments, resolveSellerAssetCandidates } from '../../src/lib/pages-routing';
import { withNoindexRobots } from '../../src/lib/serving-seo';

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

export const onRequest = async (context: {
  request: Request;
  params: { path?: string | string[] };
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  const method = context.request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return context.next();
  }
  const origin = new URL(context.request.url).origin;
  const segments = normalizeSegments(context.params.path);
  const assetRes = await fetchFirstAsset(
    context.env,
    origin,
    resolveSellerAssetCandidates(segments)
  );
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }
  // Private surface (seller studio + editor): noindex, follow for any crawler
  // that ignores robots.txt (robots.txt deliberately ALLOWS this path now so
  // Google can see the noindex — 2026-12-08 SEO audit).
  return withNoindexRobots(new Response(assetRes.body, { status: 200, headers }));
};
