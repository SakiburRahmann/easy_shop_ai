export interface SuggestProductHit {
  id: string;
  slug: string;
  title: string;
  brand: string;
  priceCents: number;
  image: string | null;
  storeName?: string;
  storeSlug?: string;
}

export interface SuggestStoreHit {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string | null;
  productCount: number;
}

export interface SearchSuggestResponse {
  products: SuggestProductHit[];
  stores: SuggestStoreHit[];
  meta?: {
    q: string;
    productCount: number;
    storeCount: number;
  };
}

export interface PriceBucketFacet {
  label: string;
  minPriceCents: number;
  maxPriceCents: number | null;
  count: number;
}

export interface ProductFacetsResponse {
  categories: Record<string, number>;
  subcategories: Record<string, number>;
  brands: Array<{ brand: string; count: number }>;
  priceBuckets: PriceBucketFacet[];
  meta?: {
    q: string | null;
    totalScanned: number;
    capped: boolean;
  };
}

export interface MobileSearchFilterInput {
  q?: string;
  categoryId?: string;
  subcategoryId?: string;
  fulfillmentType?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  minRating?: number;
  sort?: string;
  page?: number;
  limit?: number;
}

export function shouldFetchSuggestions(rawQuery: string): boolean {
  return rawQuery.trim().length >= 2;
}

export function buildMobileSearchQuery(filters: MobileSearchFilterInput): string {
  const params = new URLSearchParams();
  const q = (filters.q ?? '').trim();
  if (q) params.set('q', q);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.subcategoryId) params.set('subcategoryId', filters.subcategoryId);
  if (filters.fulfillmentType) params.set('fulfillmentType', filters.fulfillmentType);
  if (typeof filters.minPriceCents === 'number' && Number.isFinite(filters.minPriceCents)) {
    params.set('minPriceCents', String(Math.max(0, Math.trunc(filters.minPriceCents))));
  }
  if (typeof filters.maxPriceCents === 'number' && Number.isFinite(filters.maxPriceCents)) {
    params.set('maxPriceCents', String(Math.max(0, Math.trunc(filters.maxPriceCents))));
  }
  if (typeof filters.minRating === 'number' && Number.isFinite(filters.minRating) && filters.minRating > 0) {
    params.set('minRating', String(filters.minRating));
  }
  if (filters.sort) params.set('sort', filters.sort);
  if (typeof filters.page === 'number' && filters.page > 1) {
    params.set('page', String(Math.trunc(filters.page)));
  }
  params.set('limit', String(filters.limit ?? 30));
  return params.toString();
}

export function buildMobileFacetsQuery(
  filters: Pick<
    MobileSearchFilterInput,
    'q' | 'fulfillmentType' | 'minPriceCents' | 'maxPriceCents' | 'minRating'
  >
): string {
  const params = new URLSearchParams();
  const q = (filters.q ?? '').trim();
  if (q) params.set('q', q);
  if (filters.fulfillmentType) params.set('fulfillmentType', filters.fulfillmentType);
  if (typeof filters.minPriceCents === 'number' && Number.isFinite(filters.minPriceCents)) {
    params.set('minPriceCents', String(Math.max(0, Math.trunc(filters.minPriceCents))));
  }
  if (typeof filters.maxPriceCents === 'number' && Number.isFinite(filters.maxPriceCents)) {
    params.set('maxPriceCents', String(Math.max(0, Math.trunc(filters.maxPriceCents))));
  }
  if (typeof filters.minRating === 'number' && Number.isFinite(filters.minRating) && filters.minRating > 0) {
    params.set('minRating', String(filters.minRating));
  }
  return params.toString();
}

export function formatFacetCountLabel(label: string, count?: number): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return label;
  return `${label} (${Math.trunc(count)})`;
}

export function formatPriceBucketLabel(bucket: {
  label: string;
  minPriceCents: number;
  maxPriceCents: number | null;
}): string {
  const minDollars = Math.trunc(bucket.minPriceCents / 100);
  if (bucket.maxPriceCents === null) return `$${minDollars}+`;
  const maxDollars = Math.trunc(bucket.maxPriceCents / 100);
  if (minDollars === 0) return `Under $${maxDollars}`;
  return `$${minDollars}-$${maxDollars}`;
}

/**
 * True when the mobile /search grid must say out loud that the results are
 * semantic-fallback neighbors, not matches for the query (#242 parity with web).
 *
 * The API serves the closest catalog items with `meta.semantic: true` only
 * after a lexical miss; without this gate the grid silently implies the query
 * matched. A non-empty trimmed query is required so pure facet browsing
 * (empty query box) never trips the notice.
 */
export function isSemanticFallbackResults(
  query: string | null | undefined,
  meta: { semantic?: boolean } | null | undefined,
): boolean {
  return Boolean(query && query.trim().length > 0 && meta?.semantic === true);
}

/** The honest copy shown above the results grid when the fallback fires. */
export function buildSemanticFallbackNotice(query: string): string {
  const trimmed = query.trim();
  return `No exact matches for "\u201C${trimmed}\u201D — showing the closest matches from across the marketplace. Try a different wording, or ask the Platform AI assistant.`;
}
