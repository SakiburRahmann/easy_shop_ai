import type {
  CartItemDTO,
  PageBuilderAST,
  PageSection,
  PlatformAINavigationAction,
} from '@easyshop/shared';

export type MobileNavTarget =
  | { screen: 'ProductDetail'; params: { idOrSlug: string; storeSlug?: string } }
  | {
      screen: 'Search';
      params: {
        q?: string;
        categoryId?: string;
        subcategoryId?: string;
        maxPriceCents?: number;
        minPriceCents?: number;
        sort?: string;
      };
    }
  | {
      screen: 'StoresDirectory';
      params: { q?: string; categoryId?: string; subcategoryId?: string; sort?: string };
    }
  | { screen: 'Storefront'; params: { slug: string; storeId?: string } }
  | { screen: 'Cart' }
  | { screen: 'Compare'; params: { productIds: string[] } }
  | { screen: 'ConfirmAddToCart'; params: { productId: string; variantId?: string; quantity: number } }
  | { screen: 'Message'; params: { text: string } };

export function mapPlatformActionToMobileTarget(
  action: PlatformAINavigationAction
): MobileNavTarget {
  switch (action.type) {
    case 'navigate_to_product':
      return {
        screen: 'ProductDetail',
        params: { idOrSlug: action.slug || action.productId, storeSlug: action.storeSlug },
      };
    case 'navigate_to_search':
      return {
        screen: 'Search',
        params: {
          q: action.query,
          categoryId: action.categoryId,
          subcategoryId: action.subcategoryId,
          maxPriceCents: action.maxPriceCents,
          minPriceCents: action.minPriceCents,
          sort: action.sort,
        },
      };
    case 'navigate_to_stores':
      return {
        screen: 'StoresDirectory',
        params: {
          q: action.query,
          categoryId: action.categoryId,
          subcategoryId: action.subcategoryId,
          sort: action.sort,
        },
      };
    case 'navigate_to_store':
      return {
        screen: 'Storefront',
        params: { slug: action.storeSlug, storeId: action.storeId },
      };
    case 'open_cart':
      return { screen: 'Cart' };
    case 'open_compare':
      return { screen: 'Compare', params: { productIds: action.productIds } };
    case 'add_to_cart':
      return {
        screen: 'ConfirmAddToCart',
        params: {
          productId: action.productId,
          variantId: action.variantId,
          quantity: action.quantity,
        },
      };
    case 'show_message':
      return { screen: 'Message', params: { text: action.text } };
  }
}

export function getVisibleSectionsForPage(
  ast: PageBuilderAST | null | undefined,
  pageSlug = 'home'
): PageSection[] {
  if (!ast || !Array.isArray(ast.pages)) return [];
  const page = ast.pages.find((p) => p.slug === pageSlug) ?? ast.pages[0];
  if (!page) return [];
  return page.sections.filter((s) => s.visible !== false);
}

export function analyzeCartFulfillment(items: CartItemDTO[]): {
  requiresShippingAddress: boolean;
  hasDigitalItems: boolean;
  hasServiceItems: boolean;
  missingServiceSlotCount: number;
} {
  let requiresShippingAddress = false;
  let hasDigitalItems = false;
  let hasServiceItems = false;
  let missingServiceSlotCount = 0;

  for (const item of items) {
    if (item.fulfillmentType === 'physical') {
      requiresShippingAddress = true;
    } else if (item.fulfillmentType === 'digital') {
      hasDigitalItems = true;
    } else if (item.fulfillmentType === 'service') {
      hasServiceItems = true;
      if (!item.serviceSlot || !item.serviceSlot.startTime) {
        missingServiceSlotCount += 1;
      }
    }
  }

  return {
    requiresShippingAddress,
    hasDigitalItems,
    hasServiceItems,
    missingServiceSlotCount,
  };
}
