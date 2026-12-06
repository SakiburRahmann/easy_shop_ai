import { API_ORIGIN, SITE_ORIGIN, absoluteUrl } from './site-config';

/**
 * SEO sitemap builder. The old static public/sitemap.xml shipped 5 URLs only
 * — every product page and storefront (the money pages of a marketplace) was
 * invisible to search engines. Next's metadata routes (app/sitemap.ts +
 * app/robots.ts) now generate both files at build time from the env-driven
 * site config, enriched with the live top products + stores fetched from the
 * public API.
 */

export interface SitemapCoreRoute {
  path: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: number;
}

/** Core static routes (parity with the previous hand-written sitemap.xml). */
export const SITEMAP_CORE_ROUTES: readonly SitemapCoreRoute[] = [
  { path: '/', changefreq: 'daily', priority: 1.0 },
  { path: '/search', changefreq: 'daily', priority: 0.9 },
  { path: '/stores', changefreq: 'daily', priority: 0.9 },
  { path: '/compare', changefreq: 'weekly', priority: 0.6 },
  { path: '/sell', changefreq: 'weekly', priority: 0.6 },
];

export interface SitemapProductLike {
  slug?: string;
  createdAt?: string;
}

export interface SitemapStoreLike {
  slug?: string;
  createdAt?: string;
}

/** Hard caps so a runaway catalog can never explode the sitemap file. The
 * public API caps `limit` at 100 per page, so enrichment pages through the
 * best-selling products (up to 3 pages) and the first page of stores. */
const MAX_PRODUCTS = 300;
const MAX_STORES = 100;
const API_PAGE_LIMIT = 100;
const PRODUCT_PAGES = 3;

function sanitizeSlug(raw: string | undefined, seen: Set<string>): string | null {
  const slug = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/i.test(slug) || seen.has(slug)) return null;
  seen.add(slug);
  return slug;
}

function toEntries(
  origin: string,
  prefix: string,
  rows: Array<SitemapProductLike | SitemapStoreLike>,
  max: number,
  changefreq: 'daily' | 'weekly' | 'monthly',
  priority: number
): Array<{ url: string; lastModified?: string; changefreq: string; priority: number }> {
  const seen = new Set<string>();
  const entries: Array<{ url: string; lastModified?: string; changefreq: string; priority: number }> = [];
  for (const row of rows.slice(0, max)) {
    const slug = sanitizeSlug(row.slug, seen);
    if (!slug) continue;
    const lastModified = /^\d{4}-\d{2}-\d{2}T/.test(row.createdAt ?? '') ? row.createdAt : undefined;
    entries.push({
      url: absoluteUrl(origin, `${prefix}/${slug}`),
      ...(lastModified ? { lastModified } : {}),
      changefreq,
      priority,
    });
  }
  return entries;
}

/**
 * Pure sitemap assembly — unit-testable without network. Order: core routes
 * first, then products (highest value), then stores.
 */
export function buildSitemapEntries(input: {
  origin?: string;
  products?: SitemapProductLike[];
  stores?: SitemapStoreLike[];
}): Array<{ url: string; lastModified?: string; changefreq: string; priority: number }> {
  const origin = (input.origin ?? SITE_ORIGIN).replace(/\/+$/, '');

  const core = SITEMAP_CORE_ROUTES.map((route) => ({
    url: absoluteUrl(origin, route.path),
    changefreq: route.changefreq,
    priority: route.priority,
  }));
  const products = toEntries(origin, '/product', input.products ?? [], MAX_PRODUCTS, 'weekly', 0.8);
  const stores = toEntries(origin, '/store', input.stores ?? [], MAX_STORES, 'daily', 0.7);

  return [...core, ...products, ...stores];
}

/**
 * Fetch the live top products + stores for the build-time sitemap. Any
 * failure (API down at build time, bad shape, timeout) degrades to null —
 * the build never breaks over SEO enrichment.
 */
export async function fetchSitemapCollections(
  fetchImpl: typeof fetch = fetch,
  apiOrigin: string = API_ORIGIN
): Promise<{ products: SitemapProductLike[]; stores: SitemapStoreLike[] } | null> {
  // Same convention as lib/api-client: API_ORIGIN + "/api/v1" + route path.
  const apiV1 = absoluteUrl(apiOrigin, '/api/v1');
  const fetchJson = async (path: string): Promise<Array<Record<string, unknown>>> => {
    const res = await fetchImpl(absoluteUrl(apiV1, path), {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    const body = (await res.json()) as { ok?: boolean; data?: Array<Record<string, unknown>> };
    if (!body.ok || !Array.isArray(body.data)) throw new Error(`Bad payload for ${path}`);
    return body.data;
  };

  try {
    const storeRows = await fetchJson(`/stores?limit=${API_PAGE_LIMIT}&sort=best_selling`);
    const productRows: Array<Record<string, unknown>> = [];
    for (let page = 1; page <= PRODUCT_PAGES; page++) {
      const rows = await fetchJson(`/products?limit=${API_PAGE_LIMIT}&sort=best_selling&page=${page}`);
      productRows.push(...rows);
      if (rows.length < API_PAGE_LIMIT) break; // catalog exhausted early
    }
    return { products: productRows, stores: storeRows };
  } catch (err) {
    // Visible in build logs (CI included) so enrichment gaps are diagnosable,
    // but never fails the build over SEO.
    console.warn(
      '[sitemap] API enrichment skipped, shipping core routes only:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
