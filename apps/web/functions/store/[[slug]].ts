import {
  buildStorePostSeoMetadata,
  buildStoreSeoMetadata,
  ENTITY_DEFAULT_ROBOTS_META,
  ENTITY_UNAVAILABLE_ROBOTS_META,
  normalizeSegments,
  resolveEntitySeoResolution,
  resolvePagesApiOrigin,
  resolveStoreAssetCandidates,
  resolveStorefrontSeoFallbacks,
} from '../../src/lib/pages-routing';

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
  API_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
  /** Storefront slug served when the URL carries none. */
  STORE_PREVIEW_SLUG?: string;
  /** OG image used when the store has no usable image. */
  OG_IMAGE_FALLBACK_STORE?: string;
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
  // SEO fallbacks resolve from Pages env (owner no-hardcoding directive) —
  // a custom-domain deploy changes env vars, never code.
  const seoFallbacks = resolveStorefrontSeoFallbacks(env);
  const slug = segments[0] || seoFallbacks.storePreviewSlug;
  const pageSlug = segments[1] || 'home';
  // Blog post URL (/store/<slug>/blog/<post>) — the third segment is the post
  // slug; the edge function fetches the published post for its share preview
  // + BlogPosting JSON-LD (migration 2026).
  const postSlug = segments[2] || '';
  const url = new URL(request.url);
  const assetRes = await fetchFirstAsset(env, url.origin, resolveStoreAssetCandidates(slug));
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  let storePayload: {
    name?: string | null;
    tagline?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    ogImageUrl?: string | null;
    coverUrl?: string | null;
    ratingAvg?: number | null;
    ratingCount?: number | null;
  } | null = null;

  // 2026-12-09 zombie-URL fix: track HOW the API call ended so an entity the
  // API says does not exist publicly (deleted / draft — 404) is noindexed
  // instead of shipping self-canonical index,follow SEO. Transient failures
  // stay fail-open (previous behavior) so a blip never deindexes a live store.
  let entityResolution = resolveEntitySeoResolution(null);
  try {
    const apiOrigin = resolvePagesApiOrigin(env);
    const apiRes = await fetch(`${apiOrigin}/api/v1/stores/${encodeURIComponent(slug)}`);
    entityResolution = resolveEntitySeoResolution(apiRes.status);
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as {
        ok?: boolean;
        data?: { store?: typeof storePayload };
      };
      storePayload = payload?.data?.store ?? null;
    }
  } catch {
    // Graceful fallback to default store metadata
  }

  // Blog post share previews (migration 2026): fetch the published post and
  // build post-specific meta — title/excerpt/cover, article OG type, the
  // BlogPosting JSON-LD and the deep canonical. A 404 (draft/unpublished/
  // deleted post) noindexes exactly like a missing store: a URL the API says
  // does not exist publicly never ships index,follow SEO. Failures fail open
  // to the store-level meta so a blip never deindexes the storefront.
  let postMeta: ReturnType<typeof buildStorePostSeoMetadata> | null = null;
  let postUnavailable = false;
  if (pageSlug === 'blog' && postSlug) {
    try {
      const apiOrigin = resolvePagesApiOrigin(env);
      const postRes = await fetch(
        `${apiOrigin}/api/v1/stores/${encodeURIComponent(slug)}/posts/${encodeURIComponent(postSlug)}`
      );
      if (postRes.status === 404) {
        postUnavailable = true;
      } else if (postRes.ok) {
        const payload = (await postRes.json()) as {
          ok?: boolean;
          data?: {
            slug?: string;
            title?: string;
            excerpt?: string | null;
            coverUrl?: string | null;
            publishedAt?: string | null;
            updatedAt?: string | null;
          };
        };
        const post = payload?.data;
        if (post?.slug) {
          postMeta = buildStorePostSeoMetadata({
            slug,
            postSlug: post.slug,
            siteOrigin: url.origin,
            fallbackSlug: seoFallbacks.storePreviewSlug,
            fallbackOgImage: seoFallbacks.ogImageStore,
            store: storePayload,
            post: {
              title: post.title ?? null,
              excerpt: post.excerpt ?? null,
              coverUrl: post.coverUrl ?? null,
              publishedAt: post.publishedAt ?? null,
              updatedAt: post.updatedAt ?? null,
            },
          });
        }
      }
    } catch {
      // Fail open: store-level meta governs this response.
    }
  }

  const entityUnavailable = entityResolution === 'unavailable' || postUnavailable;
  if (entityUnavailable) {
    headers.set('X-Robots-Tag', 'noindex, follow');
  }

  const meta = postMeta
    ? {
        title: postMeta.title,
        description: postMeta.description,
        ogImage: postMeta.ogImage,
        ogUrl: postMeta.ogUrl,
        ogType: postMeta.ogType,
        jsonLd: postMeta.jsonLd,
      }
    : buildStoreSeoMetadata({
        slug,
        pageSlug,
        siteOrigin: url.origin,
        fallbackSlug: seoFallbacks.storePreviewSlug,
        fallbackOgImage: seoFallbacks.ogImageStore,
        store: storePayload,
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
        el.remove();
      },
    })
    .on('head', {
      element(el) {
        // Robots: resolved / fail-open pages keep the index,follow tag they
        // always shipped (remove-then-append, byte-identical output); an API-
        // confirmed missing entity is noindexed instead.
        el.append(
          entityUnavailable ? ENTITY_UNAVAILABLE_ROBOTS_META : ENTITY_DEFAULT_ROBOTS_META,
          { html: true },
        );
        // Canonical = THIS storefront URL (meta.ogUrl is subpage-aware:
        // /store/<slug> or /store/<slug>/<page>). Storefronts previously
        // shipped NO canonical at all (verified live 2026-12-08). An
        // unavailable entity ships NO canonical — a nonexistent URL has no
        // canonical form; the noindex tag alone governs it.
        if (!entityUnavailable) {
          el.append(`<link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />`, { html: true });
        }
        // schema.org/Store JSON-LD built from the SAME API payload this
        // request already fetched (no extra upstream load) — storefronts
        // previously shipped zero server-side structured data. Never emitted
        // for an unavailable entity: structured data for a store that does
        // not exist publicly is exactly the zombie signal we are removing.
        if (meta.jsonLd && !entityUnavailable) {
          el.append(`<script type="application/ld+json" id="easyshop-jsonld">${meta.jsonLd}</script>`, { html: true });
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
      },
    })
    .transform(new Response(assetRes.body, { status: 200, headers }));
};
