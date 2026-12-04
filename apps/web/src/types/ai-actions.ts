/**
 * Platform AI action types — re-declared locally for the web client until they
 * are exported as DTOs from @easyshop/shared (the Zod schemas live in
 * packages/shared/src/ai.ts; these interfaces mirror them exactly).
 */

export type PlatformAIAction =
  | { type: 'navigate_to_product'; productId: string; slug: string; storeSlug: string }
  | {
      type: 'navigate_to_search';
      query?: string;
      categoryId?: string;
      subcategoryId?: string;
      maxPriceCents?: number;
      minPriceCents?: number;
      sort?: 'relevance' | 'best_selling' | 'price_asc' | 'price_desc' | 'top_rated' | 'newest';
    }
  | {
      type: 'navigate_to_stores';
      query?: string;
      categoryId?: string;
      subcategoryId?: string;
      sort?: 'featured' | 'top_rated' | 'most_followed' | 'best_selling' | 'newest';
    }
  | { type: 'navigate_to_store'; storeId: string; storeSlug: string }
  | {
      type: 'add_to_cart';
      productId: string;
      variantId?: string;
      quantity: number;
      requiresConfirmation: boolean;
    }
  | { type: 'open_cart' }
  | { type: 'open_compare'; productIds: string[] }
  | { type: 'show_message'; text: string };

export interface PlatformAIResponse {
  reply: string;
  actions: PlatformAIAction[];
  matchedProductIds: string[];
  matchedStoreIds: string[];
}
