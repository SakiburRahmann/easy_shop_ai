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

export function parseStorePath(
  pathname: string | null | undefined,
  searchSlug?: string | null,
  searchPage?: string | null
): { slug: string; pageSlug: string } {
  const match = pathname?.match(/^\/store\/([^/?#]+)(?:\/([^/?#]+))?/);
  const slug = match?.[1] ? decodeURIComponent(match[1]) : searchSlug || 'atelier-kuro';
  const pageSlug = match?.[2] ? decodeURIComponent(match[2]) : searchPage || 'home';
  return { slug, pageSlug };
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
}

export function buildStoreSeoMetadata(input: {
  slug: string;
  pageSlug?: string;
  siteOrigin: string;
  store?: {
    name?: string | null;
    tagline?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    ogImageUrl?: string | null;
    coverUrl?: string | null;
  } | null;
}): StoreSeoMetadata {
  const slug = input.slug || 'atelier-kuro';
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
    'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80';

  return { title, description, ogImage, ogUrl, ogType: 'website' };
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
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80';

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
