interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

async function fetchFirstAsset(env: Env, origin: string, paths: string[]): Promise<Response | null> {
  for (const path of paths) {
    const res = await env.ASSETS.fetch(new Request(new URL(path, origin)));
    if (res.status >= 200 && res.status < 300) {
      return res;
    }
  }
  return null;
}

/**
 * Serves static export pages for `/seller/editor` and `/seller/*` cleanly with
 * HTTP 200 instead of `_redirects` rules pointing at `*.html` (which cause
 * Cloudflare Pages canonical URL normalization to enter a 308 loop).
 */
export const onRequestGet = async (context: {
  request: Request;
  params: { path?: string | string[] };
  env: Env;
}): Promise<Response> => {
  const origin = new URL(context.request.url).origin;
  const segments = Array.isArray(context.params.path)
    ? context.params.path
    : context.params.path
      ? [context.params.path]
      : [];
  const sub = segments.join('/').replace(/\/+$/, '');

  const candidates =
    sub === 'editor'
      ? ['/seller/editor.html', '/seller/editor/index.html', '/seller.html', '/seller/index.html']
      : ['/seller.html', '/seller/index.html', '/index.html'];

  const assetRes = await fetchFirstAsset(context.env, origin, candidates);
  if (!assetRes) {
    return context.env.ASSETS.fetch(new Request(new URL('/index.html', origin)));
  }
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(assetRes.body, { status: 200, headers });
};
