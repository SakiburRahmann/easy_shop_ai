export interface SuggestProduct {
  id: string;
  slug: string;
  title: string;
  brand: string;
  priceCents: number;
  image: string | null;
  storeName?: string;
  storeSlug?: string;
}

export interface SuggestStore {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string | null;
  productCount: number;
}

export interface SuggestResponse {
  products: SuggestProduct[];
  stores: SuggestStore[];
  meta?: { q: string; productCount: number; storeCount: number };
}

export const MIN_SUGGEST_QUERY_LEN = 2;
export const EMPTY_SUGGEST_RESPONSE: SuggestResponse = { products: [], stores: [] };

export function normalizeSuggestQuery(raw: string): string {
  return raw
    .replace(/[,()\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function shouldFetchSuggestions(raw: string): boolean {
  return normalizeSuggestQuery(raw).length >= MIN_SUGGEST_QUERY_LEN;
}

export function normalizeSuggestPayload(raw: unknown): SuggestResponse {
  if (!raw || typeof raw !== 'object') return EMPTY_SUGGEST_RESPONSE;
  const obj = raw as Record<string, unknown>;
  const productsRaw = Array.isArray(obj.products) ? obj.products : [];
  const storesRaw = Array.isArray(obj.stores) ? obj.stores : [];

  const products: SuggestProduct[] = productsRaw
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      id: String(p.id ?? ''),
      slug: String(p.slug ?? ''),
      title: String(p.title ?? ''),
      brand: String(p.brand ?? ''),
      priceCents: Number(p.priceCents ?? 0),
      image: typeof p.image === 'string' && p.image.trim() ? p.image : null,
      ...(typeof p.storeName === 'string' && p.storeName ? { storeName: p.storeName } : {}),
      ...(typeof p.storeSlug === 'string' && p.storeSlug ? { storeSlug: p.storeSlug } : {}),
    }))
    .filter((p) => Boolean(p.id && p.slug && p.title));

  const stores: SuggestStore[] = storesRaw
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      id: String(s.id ?? ''),
      slug: String(s.slug ?? ''),
      name: String(s.name ?? ''),
      tagline: String(s.tagline ?? ''),
      logoUrl: typeof s.logoUrl === 'string' && s.logoUrl.trim() ? s.logoUrl : null,
      productCount: Number(s.productCount ?? 0),
    }))
    .filter((s) => Boolean(s.id && s.slug && s.name));

  return { products, stores };
}

export function hasAnySuggestions(payload: SuggestResponse | null | undefined): boolean {
  if (!payload) return false;
  return payload.products.length > 0 || payload.stores.length > 0;
}

export interface SuggestOptionItem {
  kind: 'product' | 'store';
  href: string;
  id: string;
}

export function flattenSuggestOptions(payload: SuggestResponse): SuggestOptionItem[] {
  return [
    ...payload.products.map((p) => ({
      kind: 'product' as const,
      id: `product:${p.id}`,
      href: `/product/${encodeURIComponent(p.slug)}`,
    })),
    ...payload.stores.map((s) => ({
      kind: 'store' as const,
      id: `store:${s.id}`,
      href: `/store/${encodeURIComponent(s.slug)}`,
    })),
  ];
}

/**
 * Screen-reader status text for the header search combobox, announced through
 * an aria-live="polite" region (established platforms announce suggestion
 * availability when the listbox updates; activedescendant alone stays silent
 * until the user arrows through).
 *
 * Precedence: a non-zero count always wins (while a new fetch is in flight the
 * previous results are still what is rendered, so re-announcing a count would
 * be noise); then the first-load searching state; then the settled empty state.
 */
export function suggestStatusMessage(loading: boolean, count: number): string {
  if (count > 0) return `${count} suggestion${count === 1 ? '' : 's'} available`;
  if (loading) return 'Searching catalog…';
  return 'No suggestions available';
}

export function stepSuggestIndex(current: number, delta: 1 | -1, total: number): number {
  if (total <= 0) return -1;
  if (current < 0 || current >= total) {
    return delta > 0 ? 0 : total - 1;
  }
  return (current + delta + total) % total;
}
