import {
  buildProductSeoMetadata,
  ENTITY_DEFAULT_ROBOTS_META,
  ENTITY_UNAVAILABLE_ROBOTS_META,
  normalizeSegments,
  resolveEntitySeoResolution,
  resolvePagesApiOrigin,
  resolveProductAssetCandidates,
  resolveStorefrontSeoFallbacks,
} from '../../src/lib/pages-routing';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
  API_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
  /** OG image used when the product has no usable image. */
  OG_IMAGE_FALLBACK_PRODUCT?: string;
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

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const onRequest = async (context: {
  request: Request;
  params: { slug?: string | string[] };
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  const { request, params, env, next } = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return next();
  }

  const segments = normalizeSegments(params.slug);
  const slug = segments[0] || 'index';
  const url = new URL(request.url);
  const assetRes = await fetchFirstAsset(env, url.origin, resolveProductAssetCandidates(slug));
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  let productPayload: {
    title?: string | null;
    subtitle?: string | null;
    description?: string | null;
    images?: string[] | null;
    priceCents?: number | null;
    stockQty?: number | null;
    trackInventory?: boolean | null;
    brand?: string | null;
    ratingAvg?: number | null;
    ratingCount?: number | null;
    storeName?: string | null;
    storeCurrency?: string | null;
  } | null = null;

  // 2026-12-09 zombie-URL fix (mirrors functions/store): a product the API
  // says does not exist publicly (deleted / draft — 404) must NOT ship
  // self-canonical index,follow SEO — deleted products that were indexed
  // while live stayed in the index forever. Transient failures stay
  // fail-open (previous behavior) so a blip never deindexes a live PDP.
  // The bare placeholder (slug === 'index') keeps its exact previous
  // behavior — the API 404s /products/index by design and the placeholder
  // is a pre-existing serving decision, not this bug.
  let entityResolution = resolveEntitySeoResolution(null);
  try {
    const apiOrigin = resolvePagesApiOrigin(env);
    const apiRes = await fetch(`${apiOrigin}/api/v1/products/${encodeURIComponent(slug)}`);
    entityResolution = resolveEntitySeoResolution(apiRes.status);
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as {
        ok?: boolean;
        data?: { product?: typeof productPayload };
      };
      productPayload = payload?.data?.product ?? null;
    }
  } catch {
    // Graceful fallback to default product metadata
  }
  const entityUnavailable = entityResolution === 'unavailable' && slug !== 'index';
  if (entityUnavailable) {
    headers.set('X-Robots-Tag', 'noindex, follow');
  }

  const meta = buildProductSeoMetadata({
    slug,
    siteOrigin: url.origin,
    fallbackOgImage: resolveStorefrontSeoFallbacks(env).ogImageProduct,
    product: productPayload,
  });

  return new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]', {
      element(el) {
        el.remove();
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.remove();
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        // Placeholder keeps its shell-baked robots tag untouched (pre-existing
        // decision); real slugs go through the remove-then-append policy.
        if (slug !== 'index') {
          el.remove();
        }
      },
    })
    .on('head', {
      element(el) {
        // Canonical = THIS product URL (meta.ogUrl). The static shell ships
        // canonical /product (the placeholder) for EVERY /product/<slug> —
        // verified on production 2026-12-08: that collapsed all product URLs
        // to the stub for non-JS crawlers and fought the sitemap. The bare
        // placeholder itself (slug === 'index') keeps its shell canonical
        // (/product), which is already self-canonical there. An API-confirmed
        // missing product ships NO canonical — a nonexistent URL has no
        // canonical form; noindex alone governs it.
        if (slug !== 'index' && !entityUnavailable) {
          el.append(`<link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />`, { html: true });
        }
        if (slug !== 'index') {
          // Robots: resolved / fail-open pages keep the index,follow tag they
          // always shipped (remove-then-append, byte-identical output); an
          // API-confirmed missing product is noindexed instead.
          el.append(
            entityUnavailable ? ENTITY_UNAVAILABLE_ROBOTS_META : ENTITY_DEFAULT_ROBOTS_META,
            { html: true },
          );
        }
        el.append(`<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`, { html: true });
        el.append(`<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`, { html: true });
        el.append(`<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`, { html: true });
        el.append(`<meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`, { html: true });
        el.append(`<meta property="og:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`, { html: true });
        el.append(`<meta property="og:type" content="${meta.ogType}" />`, { html: true });
        el.append(`<meta name="twitter:card" content="summary_large_image" />`, { html: true });
        el.append(`<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`, { html: true });
        el.append(`<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`, { html: true });
        el.append(`<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`, { html: true });
        if (meta.jsonLd && !entityUnavailable) {
          // id="easyshop-jsonld" is the CLIENT's default jsonLdId in
          // useSeoHead (src/lib/seo-head.ts). The contract: the server block
          // carries that exact id so the hook finds and REPLACES it on
          // hydration — exactly one Product block at all times. Without it,
          // the client appended a SECOND Product block after hydration (two
          // entities for one page — Google rich-result ambiguity; measured on
          // production 2026-12-08). Same pattern as functions/stores.ts
          // (id="easyshop-jsonld-stores"). The builder emits jsonLd only for
          // real products, matching the client's isRealProduct gate, so the
          // placeholder never ships a block for the hook to clear.
          el.append(`<script type="application/ld+json" id="easyshop-jsonld">${meta.jsonLd}</script>`, { html: true });
        }
      },
    })
    .transform(new Response(assetRes.body, { status: 200, headers }));
};
