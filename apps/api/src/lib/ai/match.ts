export interface CompactStoreMatchInput {
  id: string;
  slug: string;
  name: string;
  tagline?: string | null;
  category_id: string;
  subcategory_id: string;
  rating_avg?: number | null;
  sales_count?: number | null;
}

export interface CompactProductMatchInput {
  id: string;
  store_id: string;
  slug: string;
  title: string;
  brand?: string | null;
  category_id: string;
  subcategory_id: string;
  fulfillment_type?: string | null;
  price_cents: number;
  rating_avg?: number | null;
  sales_count?: number | null;
  tags?: string[] | null;
}

export interface PlatformMatchCriteria {
  userMessage: string;
  searchQuery?: string;
  categoryId?: string;
  subcategoryId?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  existingProductIds: string[];
  existingStoreIds: string[];
}

export function enrichPlatformAiMatches(
  products: CompactProductMatchInput[],
  stores: CompactStoreMatchInput[],
  criteria: PlatformMatchCriteria
): { matchedProductIds: string[]; matchedStoreIds: string[] } {
  const productIds = [...criteria.existingProductIds];
  const storeIds = [...criteria.existingStoreIds];
  const rawQuery = `${criteria.searchQuery ?? ''} ${criteria.userMessage}`.toLowerCase();
  const tokens = [...new Set(rawQuery.split(/[^a-z0-9]+/).filter((t) => t.length >= 3))];

  if (productIds.length === 0) {
    const scored = products
      .map((p) => {
        if (criteria.minPriceCents !== undefined && p.price_cents < criteria.minPriceCents) return null;
        if (criteria.maxPriceCents !== undefined && p.price_cents > criteria.maxPriceCents) return null;
        let score = 0;
        if (criteria.categoryId && p.category_id === criteria.categoryId) score += 4;
        if (criteria.subcategoryId && p.subcategory_id === criteria.subcategoryId) score += 5;
        const hay = `${p.title} ${p.brand ?? ''} ${(p.tags ?? []).join(' ')} ${p.category_id} ${p.subcategory_id}`.toLowerCase();
        for (const tok of tokens) {
          if (hay.includes(tok)) score += 3;
        }
        return { p, score };
      })
      .filter((x): x is { p: CompactProductMatchInput; score: number } => x !== null && x.score > 0)
      .sort((a, b) => b.score - a.score || (b.p.sales_count ?? 0) - (a.p.sales_count ?? 0));

    for (const item of scored.slice(0, 6)) {
      if (!productIds.includes(item.p.id)) productIds.push(item.p.id);
    }
  }

  if (storeIds.length === 0) {
    const matchedProdStoreIds = new Set(
      products.filter((p) => productIds.includes(p.id)).map((p) => p.store_id)
    );
    const scoredStores = stores
      .map((s) => {
        let score = matchedProdStoreIds.has(s.id) ? 5 : 0;
        if (criteria.categoryId && s.category_id === criteria.categoryId) score += 4;
        if (criteria.subcategoryId && s.subcategory_id === criteria.subcategoryId) score += 5;
        const hay = `${s.name} ${s.tagline ?? ''} ${s.category_id} ${s.subcategory_id}`.toLowerCase();
        for (const tok of tokens) {
          if (hay.includes(tok)) score += 3;
        }
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.s.sales_count ?? 0) - (a.s.sales_count ?? 0));

    for (const item of scoredStores.slice(0, 4)) {
      if (!storeIds.includes(item.s.id)) storeIds.push(item.s.id);
    }
  }

  return {
    matchedProductIds: productIds.slice(0, 6),
    matchedStoreIds: storeIds.slice(0, 4),
  };
}
