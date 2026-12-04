interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

// Serves the static export's order page for /order/<orderId>. With
// `output: 'export'` there are no dynamic routes: the export writes
// `out/order.html` and the page reads the order id from the pathname after it
// mounts, so every id has to resolve to that one HTML file. Without this
// function Cloudflare Pages answers 404 for the deep link.
export const onRequestGet = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => {
  const origin = new URL(context.request.url).origin;

  for (const path of ['/order/index.html', '/order.html', '/order']) {
    const asset = await context.env.ASSETS.fetch(new Request(new URL(path, origin)));
    if (asset.status >= 200 && asset.status < 300) {
      const headers = new Headers(asset.headers);
      headers.set('content-type', 'text/html; charset=utf-8');
      return new Response(asset.body, { status: asset.status, headers });
    }
  }

  return context.env.ASSETS.fetch(new Request(new URL('/index.html', origin)));
};
