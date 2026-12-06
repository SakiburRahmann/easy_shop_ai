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
