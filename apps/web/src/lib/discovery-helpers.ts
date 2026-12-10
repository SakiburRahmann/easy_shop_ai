import { fulfillmentLabel } from './utils';

export function computeDiscountPercent(
  priceCents: number,
  compareAtPriceCents: number | null | undefined,
): number | null {
  if (
    typeof compareAtPriceCents !== 'number' ||
    !Number.isFinite(compareAtPriceCents) ||
    !Number.isFinite(priceCents) ||
    compareAtPriceCents <= priceCents ||
    compareAtPriceCents <= 0 ||
    priceCents < 0
  ) {
    return null;
  }
  const pct = Math.round(((compareAtPriceCents - priceCents) / compareAtPriceCents) * 100);
  return pct >= 1 ? pct : null;
}

export function getSingleCardBadge(product: {
  priceCents: number;
  compareAtPriceCents?: number | null;
  fulfillmentType: 'physical' | 'digital' | 'service';
}): { label: string; tone: 'red' | 'slate' } | null {
  const discount = computeDiscountPercent(product.priceCents, product.compareAtPriceCents);
  if (discount !== null) {
    return { label: `Save ${discount}%`, tone: 'red' };
  }
  if (product.fulfillmentType !== 'physical') {
    return { label: fulfillmentLabel(product.fulfillmentType), tone: 'slate' };
  }
  return null;
}

export function countActiveSearchFilters(filters: {
  q?: string | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  brand?: string | null;
  fulfillmentType?: string | null;
  minPriceCents?: string | null;
  maxPriceCents?: string | null;
  minRating?: string | null;
}): number {
  let count = 0;
  if (filters.q?.trim()) count++;
  if (filters.categoryId?.trim()) count++;
  if (filters.subcategoryId?.trim()) count++;
  if (filters.brand?.trim()) count++;
  if (filters.fulfillmentType?.trim()) count++;
  if (filters.minPriceCents?.trim() || filters.maxPriceCents?.trim()) count++;
  if (filters.minRating?.trim()) count++;
  return count;
}

/**
 * Path that keeps ONLY the search query (if any) and drops every filter +
 * the page param — the one-click "try something broader" action a zero-results
 * state needs (Amazon's "Clear all filters" keeps the search term).
 */
export function clearSearchFiltersPath(q?: string | null): string {
  const clean = (q ?? '').trim();
  return clean ? `/search?q=${encodeURIComponent(clean)}` : '/search';
}
