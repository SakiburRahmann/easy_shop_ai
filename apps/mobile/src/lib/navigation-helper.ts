import type {
  CartItemDTO,
  PageBuilderAST,
  PageSection,
  PlatformAINavigationAction,
} from '@easyshop/shared';
import { sanitizePriceFilterCents } from './search-filters';

/** Compare on mobile (and web) is a 2–4 product surface; more is a UI error. */
const COMPARE_LIMIT = 4;
/** Single-line add-to-cart ceiling shared with the web confirm sheet. */
const MAX_ADD_QUANTITY = 20;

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

export type NotificationNavTarget =
  | { tab: 'AccountTab'; screen: 'OrderDetail'; params: { orderId: string } }
  | { tab: 'AccountTab'; screen: 'Orders' }
  | { tab: 'AccountTab'; screen: 'SellerDashboard'; params?: { initialStoreId?: string } }
  | { tab: 'StoresTab'; screen: 'Storefront'; params: { slug: string } }
  | { tab: 'StoresTab'; screen: 'StoresDirectory'; params?: { q?: string } }
  | { tab: 'MarketplaceTab'; screen: 'ProductDetail'; params: { idOrSlug: string } }
  | { tab: 'MarketplaceTab'; screen: 'Search'; params: { q?: string } }
  | { tab: 'CartTab'; screen: 'Cart' };

/**
 * The web-app hosts whose notification deep links the app accepts. Derived
 * from EXPO_PUBLIC_APP_URL (with the production web origin as the documented
 * fallback) so a custom domain's notification links keep opening in the app;
 * every other host stays rejected (no open-redirect). Pure + env-injectable
 * at call time so unit tests can exercise both branches.
 */
export function notificationLinkHostAllowlist(
  env: { EXPO_PUBLIC_APP_URL?: string } = process.env as NodeJS.ProcessEnv & { EXPO_PUBLIC_APP_URL?: string }
): string[] {
  const raw = (env.EXPO_PUBLIC_APP_URL || 'https://easyshopai.pages.dev').trim().replace(/\/+$/, '');
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return [new URL(withScheme).hostname];
  } catch {
    return [];
  }
}

export function parseNotificationLink(
  link: string | null | undefined,
  env: { EXPO_PUBLIC_APP_URL?: string } = process.env as NodeJS.ProcessEnv & { EXPO_PUBLIC_APP_URL?: string }
): NotificationNavTarget | null {
  if (!link || typeof link !== 'string') return null;
  const trimmed = link.trim();
  if (!trimmed) return null;

  let pathname = '';
  let searchParams = new URLSearchParams();
  if (trimmed.startsWith('/')) {
    const [pathPart = '', queryPart = ''] = trimmed.split('?');
    pathname = pathPart.replace(/\/+$/, '') || '/';
    searchParams = new URLSearchParams(queryPart);
  } else {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'easyshop:') {
        return null;
      }
      if (parsed.protocol !== 'easyshop:' && !notificationLinkHostAllowlist(env).includes(parsed.hostname)) {
        return null;
      }
      pathname = parsed.pathname.replace(/\/+$/, '') || '/';
      searchParams = parsed.searchParams;
    } catch {
      return null;
    }
  }

  const orderMatch = /^\/orders?\/([^/]+)$/.exec(pathname);
  if (orderMatch?.[1]) {
    return { tab: 'AccountTab', screen: 'OrderDetail', params: { orderId: decodeURIComponent(orderMatch[1]) } };
  }
  if (pathname === '/orders') {
    return { tab: 'AccountTab', screen: 'Orders' };
  }
  const storeMatch = /^\/store\/([^/]+)$/.exec(pathname);
  if (storeMatch?.[1]) {
    return { tab: 'StoresTab', screen: 'Storefront', params: { slug: decodeURIComponent(storeMatch[1]) } };
  }
  if (pathname === '/stores') {
    const q = searchParams.get('q') ?? undefined;
    return { tab: 'StoresTab', screen: 'StoresDirectory', ...(q ? { params: { q } } : {}) };
  }
  const productMatch = /^\/product\/([^/]+)$/.exec(pathname);
  if (productMatch?.[1]) {
    return { tab: 'MarketplaceTab', screen: 'ProductDetail', params: { idOrSlug: decodeURIComponent(productMatch[1]) } };
  }
  if (pathname === '/search') {
    const q = searchParams.get('q') ?? undefined;
    return { tab: 'MarketplaceTab', screen: 'Search', params: q ? { q } : {} };
  }
  if (pathname === '/seller' || pathname.startsWith('/seller/')) {
    const storeId = searchParams.get('storeId') ?? undefined;
    return { tab: 'AccountTab', screen: 'SellerDashboard', ...(storeId ? { params: { initialStoreId: storeId } } : {}) };
  }
  if (pathname === '/cart') {
    return { tab: 'CartTab', screen: 'Cart' };
  }
  return null;
}

export function removeSavedAddressByIndex<T extends { isDefault?: boolean }>(
  addresses: readonly T[],
  index: number,
): T[] {
  if (index < 0 || index >= addresses.length) return [...addresses];
  const remaining = addresses.filter((_, i) => i !== index).map((a) => ({ ...a }));
  if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
    remaining[0]!.isDefault = true;
  }
  return remaining;
}

export function setDefaultSavedAddressByIndex<T extends { isDefault?: boolean }>(
  addresses: readonly T[],
  index: number,
): T[] {
  if (index < 0 || index >= addresses.length) return [...addresses];
  return addresses.map((a, i) => ({ ...a, isDefault: i === index }));
}

export function validatePasswordChange(newPassword: string, confirmPassword: string): string | null {
  if (newPassword.length < 8) {
    return 'New password must be at least 8 characters.';
  }
  if (newPassword !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

/**
 * Boundary hardening for payloads that reach the app from Platform AI actions.
 * The shared Zod schemas validate the API planner's own output, but a cached,
 * hand-edited or malformed payload must still be safe to consume: quantities
 * clamp to a sane positive integer, compare lists cap at the UI limit with
 * non-string ids dropped, and price bounds pass through the same sanitizer as
 * search deep links (zero/negative bounds read as "no filter", never an
 * eternally-empty results page — the M-01 class).
 */
function clampQuantity(value: number | undefined | null): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 1;
  if (n < 1) return 1;
  return Math.min(n, MAX_ADD_QUANTITY);
}

function normalizeCompareIds(value: string[] | undefined | null): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, COMPARE_LIMIT);
}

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
          maxPriceCents: sanitizePriceFilterCents(action.maxPriceCents),
          minPriceCents: sanitizePriceFilterCents(action.minPriceCents),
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
      return { screen: 'Compare', params: { productIds: normalizeCompareIds(action.productIds) } };
    case 'add_to_cart':
      return {
        screen: 'ConfirmAddToCart',
        params: {
          productId: action.productId,
          variantId: action.variantId,
          quantity: clampQuantity(action.quantity),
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
