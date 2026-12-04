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

export const onRequestGet = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => {
  const origin = new URL(context.request.url).origin;
  const assetRes = await fetchFirstAsset(context.env, origin, [
    '/orders/index.html',
    '/orders.html',
    '/orders',
  ]);
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(assetRes.body, { status: 200, headers });
};
