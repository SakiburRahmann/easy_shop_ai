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
  params: { slug: string };
  env: Env;
}): Promise<Response> => {
  const { request, params, env } = context;
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const url = new URL(request.url);

  const assetRes = await fetchFirstAsset(env, url.origin, [
    `/store/${slug}/index.html`,
    `/store/${slug}.html`,
    '/store/index.html',
    '/store.html',
    '/store',
  ]);

  let title = `${slug} | EasyShop AI Storefront`;
  let description = 'Explore products, live Store AI chat, and curated collections.';
  let ogImage = 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80';

  try {
    const apiRes = await fetch(`https://easyshop-api.easyshop-api.workers.dev/api/v1/stores/${encodeURIComponent(slug)}`);
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as {
        ok?: boolean;
        data?: { store?: { name?: string; tagline?: string; seoTitle?: string; seoDescription?: string; ogImageUrl?: string; coverUrl?: string } };
      };
      const store = payload?.data?.store;
      if (store) {
        title = store.seoTitle || `${store.name ?? slug} — EasyShop AI`;
        description = store.seoDescription || store.tagline || description;
        ogImage = store.ogImageUrl || store.coverUrl || ogImage;
      }
    }
  } catch {
    // Graceful fallback to default OG tags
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
        el.append(`<meta property="og:type" content="website" />`, { html: true });
      },
    })
    .transform(new Response(assetRes.body, { status: 200, headers }));
};

function escapeHtmlAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
