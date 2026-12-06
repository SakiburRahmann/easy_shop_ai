export interface SuggestProductItem {
  id: string;
  slug: string;
  title: string;
  brand: string;
  priceCents: number;
  image: string | null;
  storeName?: string;
  storeSlug?: string;
}

export interface SuggestStoreItem {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string | null;
  productCount: number;
}

export interface SearchSuggestPayload {
  products: SuggestProductItem[];
  stores: SuggestStoreItem[];
}

export function normalizeSuggestQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function shouldFetchSuggestions(raw: string): boolean {
  return normalizeSuggestQuery(raw).length >= 2;
}

export function hasAnySuggestions(payload: SearchSuggestPayload | null | undefined): boolean {
  if (!payload) return false;
  return (payload.products?.length ?? 0) > 0 || (payload.stores?.length ?? 0) > 0;
}
