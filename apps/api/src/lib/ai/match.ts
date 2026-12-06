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

/**
 * Words that carry no catalog-search signal. Used to clean natural-language
 * requests before they are passed as marketplace search queries.
 */
const QUERY_STOP_WORDS = new Set([
  'i', 'we', 'you', 'me', 'my', 'our', 'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at',
  'to', 'for', 'with', 'about', 'is', 'are', 'am', 'be', 'was', 'were', 'do', 'does', 'did',
  'want', 'wanted', 'need', 'needs', 'looking', 'look', 'find', 'found', 'show', 'give', 'get',
  'please', 'can', 'could', 'would', 'should', 'will', 'just', 'some', 'any', 'that', 'this',
  'these', 'those', 'have', 'has', 'had', 'buy', 'bought', 'purchase', 'order', 'wanting',
  'under', 'over', 'below', 'above', 'around', 'than', 'less', 'more', 'most', 'much', 'many',
  'best', 'good', 'great', 'nice', 'recommend', 'suggest', 'idea', 'ideas', 'help',
]);

/**
 * Turn a natural-language request ("I want to buy a red t-shirt under $50")
 * into a compact catalog-search query ("red t-shirt $50") by dropping
 * stop words and punctuation noise. Falls back to the original message
 * (truncated) when nothing usable remains.
 */
export function cleanSearchQuery(message: string, maxLen = 80): string {
  const words = (message ?? '').toLowerCase().split(/\s+/);
  const kept = words
    .map((w) => w.replace(/^[^\w$-]+|[^\w$-]+$/g, ''))
    .filter((w) => {
      if (!w) return false;
      const letters = w.replace(/[^a-z0-9]/g, '');
      return letters.length >= 2 && !QUERY_STOP_WORDS.has(w);
    });
  const cleaned = kept.join(' ').trim();
  return (cleaned || message).slice(0, maxLen).trim();
}
