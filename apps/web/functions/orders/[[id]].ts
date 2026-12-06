import { resolveOrderAssetCandidates } from '../../src/lib/pages-routing';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  const method = context.request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return context.next();
  }
  const origin = new URL(context.request.url).origin;
  for (const p of resolveOrderAssetCandidates('orders')) {
    const asset = await context.env.ASSETS.fetch(new Request(new URL(p, origin)));
    if (asset.status >= 200 && asset.status < 300) {
      const headers = new Headers(asset.headers);
      headers.set('content-type', 'text/html; charset=utf-8');
      return new Response(method === 'HEAD' ? null : asset.body, { status: 200, headers });
    }
  }
  const fallback = await context.env.ASSETS.fetch(new Request(new URL('/index.html', origin)));
  return new Response(method === 'HEAD' ? null : fallback.body, {
    status: fallback.status,
    headers: fallback.headers,
  });
};
