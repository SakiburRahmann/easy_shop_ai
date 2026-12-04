interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

export const onRequestGet = async (context: {
  request: Request;
  params: { slug: string };
  env: Env;
}): Promise<Response> => {
  const { request, params, env } = context;
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const url = new URL(request.url);

  let assetRes = await env.ASSETS.fetch(new Request(new URL(`/product/${slug}/index.html`, url.origin)));
  if (assetRes.status === 404) {
    assetRes = await env.ASSETS.fetch(new Request(new URL('/product/index.html', url.origin)));
  }
  if (assetRes.status === 404) {
    assetRes = await env.ASSETS.fetch(new Request(new URL('/index.html', url.origin)));
  }

  let title = `${slug} | EasyShop AI`;
  let description = 'Discover verified products on EasyShop AI Marketplace.';
  let ogImage = 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80';

  try {
    const apiRes = await fetch(`https://easyshop-api.easyshop-api.workers.dev/api/v1/products/${encodeURIComponent(slug)}`);
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as {
        ok?: boolean;
        data?: { product?: { title?: string; subtitle?: string; images?: string[] } };
      };
      const product = payload?.data?.product;
      if (product) {
        title = `${product.title ?? slug} — EasyShop AI`;
        description = product.subtitle || description;
        if (Array.isArray(product.images) && product.images[0]) {
          ogImage = product.images[0];
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  return new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(title);
      },
    })
    .on('head', {
      element(el) {
        el.append(`<meta property="og:title" content="${escapeHtmlAttr(title)}" />`, { html: true });
        el.append(`<meta property="og:description" content="${escapeHtmlAttr(description)}" />`, { html: true });
        el.append(`<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`, { html: true });
        el.append(`<meta property="og:type" content="product" />`, { html: true });
      },
    })
    .transform(new Response(assetRes.body, { status: 200, headers }));
};

function escapeHtmlAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
