import { DEFAULT_API_ORIGIN, normalizeOrigin } from './site-config';

export function normalizeSegments(param: string | string[] | undefined): string[] {
  if (Array.isArray(param)) {
    return param.filter((part) => Boolean(part && part.trim()));
  }
  if (typeof param === 'string' && param.trim()) {
    return param.split('/').filter(Boolean);
  }
  return [];
}

export function resolveSellerAssetCandidates(segments: string[]): string[] {
  if (segments[0] === 'editor') {
    return ['/seller/editor', '/seller/editor/index.html', '/seller/editor.html'];
  }
  return ['/seller', '/seller/index.html', '/seller.html'];
}

export function resolveStoreAssetCandidates(slug: string): string[] {
  return [
    '/store',
    '/store/index.html',
    '/store.html',
    `/store/${slug}/index.html`,
  ];
}

export function resolveProductAssetCandidates(slug: string): string[] {
  return [
    '/product/index',
    '/product/index.html',
    '/product',
    '/product.html',
    `/product/${slug}/index.html`,
  ];
}

export function resolveOrderAssetCandidates(kind: 'order' | 'orders'): string[] {
  return kind === 'order'
    ? ['/order', '/order/index.html', '/order.html']
    : ['/orders', '/orders/index.html', '/orders.html'];
}

/**
 * Asset candidates for a STATIC single-route export (/search, /cart, /admin,
 * ...), used by the exact-route Pages Functions. Same shape as the other
 * resolvers so the fallback chain (extensionless -> .html -> shell) stays
 * uniform.
 */
export function resolveSearchAssetCandidates(): string[] {
  return resolveStaticAssetCandidates('search');
}

/**
 * Generic single-route asset candidates: extensionless first, then the
 * directory index, then the .html file, then the SPA shell.
 */
export function resolveStaticAssetCandidates(route: string): string[] {
  return [`/${route}`, `/${route}/index.html`, `/${route}.html`, '/index.html'];
}

/**
 * Any query param at all (even one with an empty value) makes a /search URL
 * a faceted variant: infinite URL space that must not be indexed. The
 * canonical stays /search (static metadata); the variant itself ships
 * `noindex, follow` so crawlers keep following result links without growing
 * the index with one URL per filter combination (2026-12-08 SEO audit).
 */
export function isFacetedSearchQuery(params: URLSearchParams): boolean {
  return params.keys().next().done !== true;
}

/**
 * Canonicalizes the legacy `?query=` alias on /search (baseline audit, maintainer).
 *
 * Every internal link generator uses `q=` (Platform AI navigate_to_search,
 * clearSearchFiltersPath, header forms), but external/legacy traffic can still
 * arrive with `?query=<term>` — and until now that URL silently rendered the
 * UNFILTERED catalog (no "Results for" heading, no filtering). The SEO harm is
 * bounded — any param already ships `noindex, follow` — but the human
 * experience is broken and the URL space stays non-canonical, so legacy URLs
 * now get a permanent redirect onto the canonical form instead.
 *
 * Rules (what Amazon does for legacy param forms — canonical param wins):
 *  - `query` is dropped entirely (ALL occurrences, first value wins when `q`
 *    is absent).
 *  - every other param (sort, page, categoryId, minPriceCents, ...) is
 *    preserved in its original order.
 *  - `q` always wins when both are present — never silently overwrite it.
 *
 * Returns the merged query string when it DIFFERS from the input (i.e. a
 * redirect is warranted), or `null` when the URL is already canonical so
 * callers can pass through without touching the response. Pure + typed so the
 * Pages Function stays a thin shell and every edge case is unit-testable.
 */
export function canonicalizeSearchQueryParams(params: URLSearchParams): string | null {
  if (!params.has('query')) return null;

  const legacyValue = params.get('query') ?? '';
  const merged = new URLSearchParams();
  params.forEach((value, key) => {
    if (key === 'query') return;
    merged.append(key, value);
  });
  if (!merged.has('q') && legacyValue !== '') {
    merged.set('q', legacyValue);
  }

  const mergedString = merged.toString();
  return mergedString === params.toString() ? null : mergedString;
}

export function parseStorePath(
  pathname: string | null | undefined,
  searchSlug?: string | null,
  searchPage?: string | null
): { slug: string; pageSlug: string; postSlug: string | null } {
  // Three segments after /store = a blog post URL (/store/<slug>/blog/<post>),
  // the clean-URL shape the 09:28Z directive requires for the blog page class
  // (migration 2026). One optional extra group, everything else unchanged.
  const match = pathname?.match(/^\/store\/([^/?#]+)(?:\/([^/?#]+))?(?:\/([^/?#]+))?/);
  const slug = match?.[1] ? decodeURIComponent(match[1]) : searchSlug || 'atelier-kuro';
  const pageSlug = match?.[2] ? decodeURIComponent(match[2]) : searchPage || 'home';
  const postSlug = match?.[3] ? decodeURIComponent(match[3]) : null;
  return { slug, pageSlug, postSlug };
}

export function resolvePagesApiOrigin(env?: {
  API_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
}): string {
  return (
    normalizeOrigin(env?.API_URL) ??
    normalizeOrigin(env?.NEXT_PUBLIC_API_URL) ??
    DEFAULT_API_ORIGIN
  );
}

/**
 * Request-time SEO fallbacks for the Pages Functions, resolved from the Pages
 * project env so a custom-domain deployment changes env vars, never code
 * (owner no-hardcoding directive — extends #118's API_ORIGIN sweep to the
 * remaining display fallbacks).
 */
export interface PagesSeoFallbackEnv {
  /** Storefront slug served when a /store URL carries none. */
  STORE_PREVIEW_SLUG?: string;
  /** OG image for stores when the store has no usable image. */
  OG_IMAGE_FALLBACK_STORE?: string;
  /** OG image for products when the product has no usable image. */
  OG_IMAGE_FALLBACK_PRODUCT?: string;
}

/** Production fallbacks — the exact values previously hardcoded, so behavior
 * stays byte-identical when env is absent (local dev, tests, CI). */
export const DEFAULT_STORE_PREVIEW_SLUG = 'atelier-kuro';
export const DEFAULT_OG_IMAGE_STORE =
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80';
export const DEFAULT_OG_IMAGE_PRODUCT =
  'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80';

/** URL-path-safe lowercase slug; null when unusable (fail closed). */
export function normalizeSeoSlug(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (!trimmed || trimmed.length > 96) return null;
  return /^[a-z0-9][a-z0-9-]*$/.test(trimmed) ? trimmed : null;
}

/** Absolute http(s) URL with path preserved (OG images need the full URL). */
export function normalizeSeoImageUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.href;
  } catch {
    return null;
  }
}

export interface StorefrontSeoFallbacks {
  storePreviewSlug: string;
  ogImageStore: string;
  ogImageProduct: string;
}

/** Pure resolver (DI-friendly) for the Pages Functions' SEO fallback config. */
export function resolveStorefrontSeoFallbacks(
  env: PagesSeoFallbackEnv = {},
): StorefrontSeoFallbacks {
  return {
    storePreviewSlug: normalizeSeoSlug(env.STORE_PREVIEW_SLUG) ?? DEFAULT_STORE_PREVIEW_SLUG,
    ogImageStore: normalizeSeoImageUrl(env.OG_IMAGE_FALLBACK_STORE) ?? DEFAULT_OG_IMAGE_STORE,
    ogImageProduct: normalizeSeoImageUrl(env.OG_IMAGE_FALLBACK_PRODUCT) ?? DEFAULT_OG_IMAGE_PRODUCT,
  };
}

/**
 * Serving-layer resolution policy for the entity Pages Functions (storefront
 * + PDP). 2026-12-09 zombie-URL fix: when the API answers 404 for a slug
 * (deleted or draft entity — e.g. the QA fixture purge flipped probe stores/
 * products to draft), the functions used to keep serving self-canonical,
 * `index, follow` SEO (plus a Store JSON-LD for storefronts) — telling
 * crawlers a nonexistent URL is a real, canonical page. Those URLs had been
 * indexed while the entities were live and never dropped afterwards.
 *
 * Policy:
 * - `resolved` — API said OK: full entity SEO (canonical, JSON-LD, index).
 * - `unavailable` — API answered 404: the entity is not publicly available.
 *   Serve the shell (the client renders its not-found state) but tell
 *   crawlers `noindex, follow`, ship NO canonical and NO JSON-LD, and set
 *   the X-Robots-Tag header. Follow (not nofollow) so link discovery from
 *   the shell's nav/footer keeps working.
 * - `fail_open` — network failure or a non-404 non-2xx status (401/403/429/
 *   5xx): transient. Keep the exact previous behavior so a momentary API
 *   blip can never deindex a live storefront or PDP.
 */
export type EntitySeoResolution = 'resolved' | 'unavailable' | 'fail_open';

export function resolveEntitySeoResolution(apiStatus: number | null): EntitySeoResolution {
  if (apiStatus === null) return 'fail_open';
  if (apiStatus === 404) return 'unavailable';
  if (apiStatus >= 200 && apiStatus < 300) return 'resolved';
  return 'fail_open';
}

/** Remove-then-append robots meta for the `unavailable` branch. The static
 * shell bakes `index, follow` in the root layout, so the functions remove it
 * and append this one (single-tag guarantee — the established convention). */
export const ENTITY_UNAVAILABLE_ROBOTS_META =
  '<meta name="robots" content="noindex, follow" />';

/** Byte-identical re-append for the non-unavailable branches (the shell's tag
 * is removed first, so resolved pages keep exactly the tag they ship today). */
export const ENTITY_DEFAULT_ROBOTS_META = '<meta name="robots" content="index, follow" />';

function formatSubpageLabel(pageSlug: string): string {
  const clean = pageSlug.trim().toLowerCase();
  if (!clean || clean === 'home') return '';
  if (clean === 'faq') return 'FAQ';
  return clean
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface StoreSeoMetadata {
  title: string;
  description: string;
  ogImage: string;
  ogUrl: string;
  ogType: 'website';
  /** schema.org/Store block for server-side injection (null when no slug). */
  jsonLd: string | null;
}

export function buildStoreSeoMetadata(input: {
  slug: string;
  pageSlug?: string;
  siteOrigin: string;
  /** Env-derived overrides (Pages env) — defaults keep behavior identical. */
  fallbackSlug?: string;
  fallbackOgImage?: string;
  store?: {
    name?: string | null;
    tagline?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    ogImageUrl?: string | null;
    coverUrl?: string | null;
    ratingAvg?: number | null;
    ratingCount?: number | null;
  } | null;
}): StoreSeoMetadata {
  const slug = input.slug || input.fallbackSlug || DEFAULT_STORE_PREVIEW_SLUG;
  const pageSlug = (input.pageSlug || 'home').trim() || 'home';
  const subLabel = formatSubpageLabel(pageSlug);
  const storeName = input.store?.name?.trim() || slug;
  const baseOrigin = input.siteOrigin.replace(/\/+$/, '');
  const ogUrl =
    subLabel && pageSlug !== 'home'
      ? `${baseOrigin}/store/${encodeURIComponent(slug)}/${encodeURIComponent(pageSlug)}`
      : `${baseOrigin}/store/${encodeURIComponent(slug)}`;
  const title = subLabel
    ? `${subLabel} — ${storeName} | EasyShop AI`
    : input.store?.seoTitle?.trim() || `${storeName} — EasyShop AI`;
  const description =
    input.store?.seoDescription?.trim() ||
    input.store?.tagline?.trim() ||
    'Explore products, live Store AI chat, and curated collections.';
  const ogImage =
    input.store?.ogImageUrl?.trim() ||
    input.store?.coverUrl?.trim() ||
    input.fallbackOgImage ||
    DEFAULT_OG_IMAGE_STORE;

  // schema.org/Store JSON-LD for server-side injection into the storefront
  // HTML (2026-12-08 SEO audit: storefronts — the money pages — shipped ZERO
  // structured data server-side; only /stores directory had ItemList via
  // #221 and PDP had Product via the product Function). AggregateRating only
  // when ratingCount > 0 — same clamp-to-5 / 1-decimal conventions as
  // buildStoresJsonLd. Angles are escaped exactly like the Product builder so
  // no `</script>` break-out is possible through store-supplied strings.
  let jsonLd: string | null = null;
  if (slug) {
    const ld: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: storeName,
      description,
      url: ogUrl,
      image: [ogImage],
    };
    const ratingCount = input.store?.ratingCount ?? null;
    const ratingAvg = input.store?.ratingAvg ?? null;
    if (typeof ratingCount === 'number' && ratingCount > 0 && typeof ratingAvg === 'number') {
      ld.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.min(5, ratingAvg).toFixed(1),
        reviewCount: ratingCount,
      };
    }
    jsonLd = JSON.stringify(ld).replace(/</g, '\\u003c');
  }

  return { title, description, ogImage, ogUrl, ogType: 'website', jsonLd };
}

export interface StorePostSeoMetadata {
  title: string;
  description: string;
  ogImage: string;
  ogUrl: string;
  ogType: 'article';
  jsonLd: string;
}

/**
 * SEO metadata for a storefront blog post URL (/store/<slug>/blog/<post>) —
 * the share-preview + structured-data face of the blog page class (migration
 * 2026). Mirrors buildStoreSeoMetadata's conventions: excerpt-backed
 * description with store fallbacks, cover image with OG fallbacks, canonical
 * post URL, and a schema.org/BlogPosting node built from the SAME API payload
 * the edge function already fetched (no extra upstream load). Angles are
 * escaped exactly like the Store/Product builders so no `</script>` break-out
 * is possible through seller-supplied strings.
 */
export function buildStorePostSeoMetadata(input: {
  slug: string;
  postSlug: string;
  siteOrigin: string;
  fallbackSlug?: string;
  fallbackOgImage?: string;
  store?: { name?: string | null; tagline?: string | null; ogImageUrl?: string | null; coverUrl?: string | null } | null;
  post?: {
    title?: string | null;
    excerpt?: string | null;
    coverUrl?: string | null;
    publishedAt?: string | null;
    updatedAt?: string | null;
  } | null;
}): StorePostSeoMetadata {
  const slug = input.slug || input.fallbackSlug || DEFAULT_STORE_PREVIEW_SLUG;
  const storeName = input.store?.name?.trim() || slug;
  const postTitle = input.post?.title?.trim();
  const baseOrigin = input.siteOrigin.replace(/\/+$/, '');
  const ogUrl = `${baseOrigin}/store/${encodeURIComponent(slug)}/blog/${encodeURIComponent(input.postSlug)}`;
  const title = postTitle
    ? `${postTitle} — ${storeName} | EasyShop AI`
    : `${storeName} — EasyShop AI`;
  const description =
    input.post?.excerpt?.trim() ||
    input.store?.tagline?.trim() ||
    'Explore products, live Store AI chat, and curated collections.';
  const ogImage =
    input.post?.coverUrl?.trim() ||
    input.store?.ogImageUrl?.trim() ||
    input.store?.coverUrl?.trim() ||
    input.fallbackOgImage ||
    DEFAULT_OG_IMAGE_STORE;

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: postTitle || `Post by ${storeName}`,
    description,
    url: ogUrl,
    image: [ogImage],
    author: { '@type': 'Organization', name: storeName },
    publisher: { '@type': 'Organization', name: storeName },
    mainEntityOfPage: { '@type': 'WebPage', '@id': ogUrl },
  };
  const publishedAt = input.post?.publishedAt;
  if (publishedAt && !Number.isNaN(Date.parse(publishedAt))) {
    ld.datePublished = new Date(publishedAt).toISOString();
    const updatedAt = input.post?.updatedAt;
    ld.dateModified =
      updatedAt && !Number.isNaN(Date.parse(updatedAt))
        ? new Date(updatedAt).toISOString()
        : ld.datePublished;
  }
  const jsonLd = JSON.stringify(ld).replace(/</g, '\\u003c');

  return { title, description, ogImage, ogUrl, ogType: 'article', jsonLd };
}

export interface ProductSeoMetadata {
  title: string;
  description: string;
  ogImage: string;
  ogUrl: string;
  ogType: 'product';
  jsonLd: string;
}

export function buildProductSeoMetadata(input: {
  slug: string;
  siteOrigin: string;
  /** Env-derived OG fallback (Pages env) — default keeps behavior identical. */
  fallbackOgImage?: string;
  product?: {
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
  } | null;
}): ProductSeoMetadata {
  const slug = input.slug || 'index';
  const baseOrigin = input.siteOrigin.replace(/\/+$/, '');
  const ogUrl = `${baseOrigin}/product/${encodeURIComponent(slug)}`;
  const prod = input.product;
  const title = prod?.title?.trim()
    ? `${prod.title.trim()} — EasyShop AI`
    : `${slug} | EasyShop AI`;
  const description =
    prod?.subtitle?.trim() ||
    prod?.description?.trim().slice(0, 160) ||
    'Discover verified products on EasyShop AI Marketplace.';
  const ogImage =
    (Array.isArray(prod?.images) && prod.images[0]) ||
    input.fallbackOgImage ||
    DEFAULT_OG_IMAGE_PRODUCT;

  let jsonLd = '';
  if (prod?.title) {
    const currency =
      prod.storeCurrency && /^[A-Z]{3}$/i.test(prod.storeCurrency)
        ? prod.storeCurrency.toUpperCase()
        : 'USD';
    const inStock = !prod.trackInventory || Number(prod.stockQty ?? 0) > 0;
    const ld: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: prod.title,
      description,
      image: Array.isArray(prod.images) && prod.images.length > 0 ? prod.images : [ogImage],
      url: ogUrl,
      offers: {
        '@type': 'Offer',
        priceCurrency: currency,
        price: (Number(prod.priceCents ?? 0) / 100).toFixed(2),
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: ogUrl,
      },
    };
    if (prod.brand) {
      ld.brand = { '@type': 'Brand', name: prod.brand };
    }
    if (typeof prod.ratingCount === 'number' && prod.ratingCount > 0 && typeof prod.ratingAvg === 'number') {
      ld.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: prod.ratingAvg.toFixed(1),
        reviewCount: prod.ratingCount,
      };
    }
    jsonLd = JSON.stringify(ld).replace(/</g, '\\u003c');
  }

  return { title, description, ogImage, ogUrl, ogType: 'product', jsonLd };
}

export interface StoresDirectorySeoStore {
  slug?: string | null;
  name?: string | null;
  tagline?: string | null;
  description?: string | null;
  ratingAvg?: number | null;
  ratingCount?: number | null;
}

/**
 * Server-side schema.org/ItemList for the /stores directory, appended to the
 * raw HTML by functions/stores.ts (2026-12-08 SEO audit: the directory — a
 * primary crawl surface — shipped ZERO structured data server-side; #221's
 * block is client-injected, invisible to crawlers that do not execute JS).
 *
 * Mirrors the client builder buildStoresJsonLd (lib/seo-head.ts) EXACTLY:
 * per-item Store name + absolute /store/<slug> url + 160-char description
 * (tagline || description) + AggregateRating only when ratingCount > 0 and
 * ratingAvg > 0, clamped to 5 and rounded to 1 decimal; numberOfItems = the
 * query total when known, else the list length.
 *
 * The injected <script> carries id="easyshop-jsonld-stores" so the client
 * hook (useSeoHead) FINDS AND REPLACES it on hydration — exactly one block
 * exists at all times (strictly better than the PDP's post-#224 dual-block,
 * which has no id on the server copy for the client to replace).
 *
 * Angles are escaped like the Product/Store builders so no `</script>`
 * break-out is possible through store-supplied strings. Null when the list
 * is empty → the function passes the asset through untouched (fail open to
 * the static shell, never ship a broken block).
 */
export function buildStoresDirectoryJsonLd(input: {
  stores: StoresDirectorySeoStore[];
  total?: number | null;
  origin: string;
}): string | null {
  const usable = (input.stores ?? []).filter((s) => s && s.name && s.slug);
  if (usable.length === 0) return null;

  const baseOrigin = input.origin.replace(/\/+$/, '');
  const itemListElement = usable.map((store, i) => {
    const item: Record<string, unknown> = { '@type': 'Store', name: store.name };
    item.url = `${baseOrigin}/store/${encodeURIComponent(String(store.slug))}`;
    const blurb = (store.tagline || store.description || '').trim();
    if (blurb) item.description = blurb.slice(0, 160);
    const ratingCount = store.ratingCount ?? null;
    const ratingAvg = store.ratingAvg ?? null;
    if (typeof ratingCount === 'number' && ratingCount > 0 && typeof ratingAvg === 'number' && ratingAvg > 0) {
      item.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.min(5, Math.round(ratingAvg * 10) / 10),
        reviewCount: ratingCount,
      };
    }
    return { '@type': 'ListItem', position: i + 1, item };
  });

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    numberOfItems:
      typeof input.total === 'number' && input.total > 0 ? input.total : itemListElement.length,
    itemListElement,
  };
  return JSON.stringify(ld).replace(/</g, '\\u003c');
}

/**
 * Public Lane 3 surfaces whose static shells bake correct per-route
 * `<title>` / `<meta name="description">` but still bleed the ROOT LAYOUT's
 * homepage og and twitter meta tags (generic title/description + og:url of the
 * bare origin) into the raw HTML every non-JS social/preview crawler sees.
 * Verified on production 2026-12-08 (maintainer cycle 8): /search /stores
 * /compare /app all served the homepage's og block; the PDP got per-slug
 * social meta in #224, these four routes did not.
 *
 * The builder emits the SAME title/description strings the routes declare in
 * their static `metadata` (page.tsx files) so the server-injected og block
 * always agrees with the page the client renders. og:title uses the
 * established " — EasyShop AI" suffix convention (buildProductSeoMetadata /
 * buildStoreSeoMetadata), not the layout's "%s | EasyShop AI" <title> pipe.
 */
export type PublicLane3Route = 'search' | 'stores' | 'compare' | 'app';

export interface RouteSeoMetadata {
  title: string;
  description: string;
  ogImage: string;
  ogUrl: string;
  ogType: 'website';
}

const PUBLIC_ROUTE_SEO_CONTENT: Record<PublicLane3Route, { title: string; description: string }> = {
  search: {
    title: 'Search products & stores — EasyShop AI',
    description:
      'Search the EasyShop AI marketplace with multi-facet filters — category, price, rating, store, and more. Find exactly what you need, fast.',
  },
  stores: {
    title: 'Stores directory — EasyShop AI',
    description:
      'Browse independent stores on EasyShop AI — from boutiques to specialists. Visit a store, chat with its AI assistant, and shop its full catalog.',
  },
  compare: {
    title: 'Compare products side by side — EasyShop AI',
    description:
      'Compare up to 4 products side by side — price, variants, wholesale tiers, ratings, and store info — and pick the best option with confidence.',
  },
  app: {
    title: 'Get the app — EasyShop AI for Android',
    description:
      'Download the official EasyShop AI Android app: shop the marketplace, track orders, chat with store AIs and compare products on the go.',
  },
};

/** Shared brand OG image served from the site itself (relative to origin). */
export const ROUTE_OG_IMAGE_PATH = '/images/marketplace-hero.jpg';

/**
 * Pure, function-safe social metadata for a public Lane 3 route.
 * Throws on an unknown route (a programming error, never a runtime condition)
 * so a typo fails loudly in tests instead of shipping homepage tags again.
 */
export function buildRouteSeoMetadata(input: {
  route: PublicLane3Route;
  siteOrigin: string;
}): RouteSeoMetadata {
  const content = PUBLIC_ROUTE_SEO_CONTENT[input.route];
  if (!content) {
    throw new Error(`buildRouteSeoMetadata: unknown route "${String(input.route)}"`);
  }
  const baseOrigin = input.siteOrigin.replace(/\/+$/, '');
  return {
    title: content.title,
    description: content.description,
    ogImage: `${baseOrigin}${ROUTE_OG_IMAGE_PATH}`,
    ogUrl: `${baseOrigin}/${input.route}`,
    ogType: 'website',
  };
}

/**
 * QA: map a plural `/products/...` pathname onto the canonical singular
 * `/product/...` web route. The API namespace is plural (`/api/v1/products`),
 * so external links, crawls, and integrations that copy the API convention
 * produce plural web URLs; the static export only ships the singular route,
 * and Cloudflare Pages returned 404 for the plural form (verified live on
 * easyshopai.pages.dev with three real product slugs, 2026-12-25). Returns
 * the redirect target with the original segments, trailing slash, and
 * percent-encoding preserved byte-for-byte (no decode/encode round-trip), or
 * null when the pathname is not a plural-products route.
 */
export function canonicalProductRoutePath(pathname: string): string | null {
  if (!/^\/products(\/|$)/.test(pathname)) {
    return null;
  }
  return pathname.replace(/^\/products(?=\/|$)/, '/product');
}
