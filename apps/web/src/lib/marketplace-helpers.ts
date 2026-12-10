import { BUSINESS_TAXONOMY } from '@easyshop/shared';

const CATEGORY_NAME_BY_ID = new Map<string, string>(
  BUSINESS_TAXONOMY.map((cat) => [cat.id, cat.name]),
);

/** Resolves a taxonomy category ID to its display name with a clean fallback. */
export function getCategoryName(categoryId: string | undefined | null): string {
  if (!categoryId) return 'Marketplace';
  const match = CATEGORY_NAME_BY_ID.get(categoryId);
  if (match) return match;
  return categoryId
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Formats singular/plural labels cleanly (e.g. "1 rating" vs "2 ratings"). */
export function formatCountLabel(count: number, singular: string, plural?: string): string {
  const safe = Number.isFinite(count) ? count : 0;
  const word = safe === 1 ? singular : (plural ?? `${singular}s`);
  return `${safe} ${word}`;
}

/** Normalizes auth email input (trims surrounding spaces and lowercases). */
export function normalizeAuthEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Converts user-entered USD dollars string ("50" or "49.99") to integer cents. */
export function dollarsInputToCents(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return '';
  return String(Math.round(num * 100));
}

/** Converts URL `minPriceCents`/`maxPriceCents` back into dollar string for inputs. */
export function centsToDollarsInput(rawCents: string | undefined | null): string {
  if (!rawCents) return '';
  const num = Number(rawCents);
  if (!Number.isFinite(num) || num < 0) return '';
  const dollars = num / 100;
  return Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2);
}

/** Resolves a product slug from either dynamic route param, pathname, or `?slug=`. */
export function resolveProductSlug(
  paramSlug: string | undefined,
  pathname?: string,
  searchSlug?: string | null,
): string {
  if (paramSlug && paramSlug !== 'index') return paramSlug;
  if (searchSlug && searchSlug.trim()) return searchSlug.trim();
  if (pathname) {
    const parts = pathname.split('/').filter(Boolean);
    const i = parts.indexOf('product');
    if (i >= 0 && parts[i + 1] && parts[i + 1] !== 'index') {
      return parts[i + 1]!;
    }
  }
  return 'index';
}

/** Human-readable label for a /products/facets price bucket. */
export function formatFacetPriceBucketLabel(bucket: {
  label: string;
  minPriceCents: number;
  maxPriceCents: number | null;
}): string {
  const minDollars = Math.round(bucket.minPriceCents / 100);
  if (bucket.minPriceCents === 0 && bucket.maxPriceCents !== null) {
    return `Under $${Math.round(bucket.maxPriceCents / 100)}`;
  }
  if (bucket.maxPriceCents === null) {
    return `$${minDollars}+`;
  }
  return `$${minDollars} - $${Math.round(bucket.maxPriceCents / 100)}`;
}

/** Picks the first bookable service slot that is actually available. */
export function pickFirstAvailableServiceSlot(
  slots: Array<{ date?: string; startTime: string; endTime: string; available: boolean }> | undefined | null,
): { date?: string; startTime: string; endTime: string; available: true } | null {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  const open = slots.find((s) => s.available !== false);
  if (!open) return null;
  return {
    date: open.date,
    startTime: open.startTime,
    endTime: open.endTime,
    available: true,
  };
}

/** True only for profiles whose role grants access to Seller Studio navigation. */
export function shouldShowSellerStudioNav(profile: { role?: string | null } | null | undefined): boolean {
  return Boolean(profile && profile.role && profile.role !== 'customer');
}

/**
 * True when /search must tell the visitor the results are semantic-fallback
 * neighbors rather than matches for their query.
 *
 * The API serves the closest catalog items with `meta.semantic: true` only
 * after a lexical miss (a lexical hit never sets the flag — verified against
 * production). Without this notice the grid renders as if the query matched,
 * which silently lies to the user for any query the catalog can't answer.
 * A non-empty query is required so pure facet/filter browsing never shows it.
 */
export function isSemanticFallbackResults(
  query: string | undefined | null,
  meta: { semantic?: boolean } | null | undefined,
): boolean {
  return Boolean(query && query.trim().length > 0 && meta?.semantic === true);
}

/**
 * Mobile sticky buy bar visibility (Shopify-Dawn pattern, PDP).
 *
 * On viewports below the `lg` breakpoint the PDP gallery + variant rows push
 * the inline buy box below the fold; once the buy box scrolls fully above the
 * viewport top (its bounding rect bottom < 0), a compact sticky bar slides up
 * with the live price and the same CTA state. Desktop (>= 1024px) never shows
 * the bar, and a buy box still at/below the viewport top never triggers it —
 * so the bar never appears before the user has actually scrolled past.
 */
export function shouldShowStickyBuyBar(
  isMobileViewport: boolean,
  buyBoxBottomPx: number,
): boolean {
  return isMobileViewport && buyBoxBottomPx < 0;
}

/**
 * Canonical /search sort values — the exact set the API validates
 * (`MarketplaceSearchQuerySchema.sort`, packages/shared) plus their labels.
 * Single source of truth for both the sort <select> options and URL-param
 * normalization, so the UI and the API call can never drift apart.
 */
export const SEARCH_SORTS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'newest', label: 'Newest' },
  { value: 'best_selling', label: 'Best selling' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'top_rated', label: 'Highest rated' },
] as const;

export type SearchSort = (typeof SEARCH_SORTS)[number]['value'];

/**
 * Normalizes a `?sort=` URL param onto a value the API actually accepts.
 *
 * The API is server-authoritative: an unknown sort is a 400 (Zod enum), and
 * that 400 is correct. But the /search client must never turn a hostile or
 * stale URL into a LYING zero-result page — Amazon-style, an unrecognized
 * sort falls back to the default ordering instead of erroring the search.
 * Trim + lowercase first so `?sort=NEW` still behaves as its obvious intent;
 * anything that still misses the allowlist (garbage, injection attempts,
 * empty) falls back to 'relevance'.
 */
export function normalizeSearchSort(value: string | null | undefined): SearchSort {
  const candidate = (value ?? '').trim().toLowerCase();
  for (const s of SEARCH_SORTS) {
    if (s.value === candidate) return s.value;
  }
  return 'relevance';
}

/** Canonical /stores directory sort values — mirrors StoresDirectoryQuerySchema. */
export const STORE_SORTS = [
  'featured',
  'top_rated',
  'most_followed',
  'best_selling',
  'newest',
] as const;

export type StoreSort = (typeof STORE_SORTS)[number];

/**
 * Same hostile-param discipline as normalizeSearchSort, for /stores: the API
 * 400s an unknown sort (correct server behavior), but the directory must not
 * turn a stale/hostile URL into an error page. Unknown → 'featured'.
 */
export function normalizeStoreSort(value: string | null | undefined): StoreSort {
  const candidate = (value ?? '').trim().toLowerCase();
  for (const s of STORE_SORTS) {
    if (s === candidate) return s;
  }
  return 'featured';
}

/**
 * Normalizes a `?page=` URL param onto a positive integer: non-numeric,
 * zero, negative and hostile values degrade to page 1 instead of a 400
 * round-trip. Values beyond the result count stay legal — the API decides
 * (server-authoritative) whether that is an empty page or an error.
 */
export function normalizePageParam(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  if (!/^[0-9]+$/.test(raw)) return '1'; // full-string digits only — '12abc' is page 1
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? String(n) : '1';
}
