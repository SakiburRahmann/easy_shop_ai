import type { PageBuilderAST, ProductDTO } from '@easyshop/shared';
import type { SavedAddress } from '../context/AuthContext';

export type SecondaryHeroTarget =
  | { type: 'page'; slug: string }
  | { type: 'product'; product: ProductDTO }
  | { type: 'none' };

export function resolveStorefrontSecondaryTarget(
  ast: PageBuilderAST,
  products: ProductDTO[],
): SecondaryHeroTarget {
  const pages = Array.isArray(ast.pages) ? ast.pages : [];
  const preferredSlugs = ['about', 'story', 'faq', 'services', 'catalog', 'contact'];
  for (const candidate of preferredSlugs) {
    const match = pages.find((p) => p.slug === candidate);
    if (match) {
      return { type: 'page', slug: match.slug };
    }
  }
  const firstSlug = pages[0]?.slug;
  const fallbackPage = pages.find((p) => p.slug !== firstSlug);
  if (fallbackPage) {
    return { type: 'page', slug: fallbackPage.slug };
  }
  if (products.length > 0) {
    return { type: 'product', product: products[1] ?? products[0]! };
  }
  return { type: 'none' };
}

export function findCollectionPreviewProduct(
  collectionId: string,
  collectionTitle: string,
  products: ProductDTO[],
): ProductDTO | null {
  if (!products.length) return null;
  const needle = collectionTitle.trim().toLowerCase();
  if (needle) {
    const match = products.find((p) => {
      const hay = `${p.title} ${p.subtitle} ${p.tags.join(' ')} ${p.categoryId} ${p.subcategoryId}`.toLowerCase();
      return hay.includes(needle) || p.tags.some((t) => t.toLowerCase() === collectionId.toLowerCase());
    });
    if (match) return match;
  }
  return products[0] ?? null;
}

export function computePercentOff(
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
  return pct > 0 ? pct : 1;
}

export function canQuickAddProduct(
  product: Pick<ProductDTO, 'status' | 'fulfillmentType' | 'trackInventory' | 'stockQty' | 'variants'>,
): { allowed: boolean; reason: 'ok' | 'unavailable' | 'out_of_stock' | 'choose_options' } {
  if (product.status && product.status !== 'active') {
    return { allowed: false, reason: 'unavailable' };
  }
  if ((product.variants?.length ?? 0) > 0 || product.fulfillmentType === 'service') {
    return { allowed: false, reason: 'choose_options' };
  }
  if (product.trackInventory && product.stockQty <= 0) {
    return { allowed: false, reason: 'out_of_stock' };
  }
  return { allowed: true, reason: 'ok' };
}

export function removeSavedAddress<T extends Pick<SavedAddress, 'isDefault'>>(
  addresses: T[],
  index: number,
): T[] {
  if (index < 0 || index >= addresses.length) return [...addresses];
  const next = addresses.filter((_, idx) => idx !== index).map((a) => ({ ...a }));
  if (next.length > 0 && !next.some((a) => a.isDefault)) {
    next[0]!.isDefault = true;
  }
  return next;
}

export function setDefaultSavedAddress<T extends Pick<SavedAddress, 'isDefault'>>(
  addresses: T[],
  index: number,
): T[] {
  if (index < 0 || index >= addresses.length) return [...addresses];
  return addresses.map((a, idx) => ({ ...a, isDefault: idx === index }));
}

export type MobileNotificationRoute =
  | { tab: 'AccountTab'; screen: 'OrderDetail'; params: { orderId: string } }
  | { tab: 'AccountTab'; screen: 'Orders' }
  | {
      tab: 'AccountTab';
      screen: 'SellerDashboard';
      params?: {
        initialStoreId?: string;
        initialTab?: 'chats';
        initialConversationId?: string;
      };
    }
  | { tab: 'StoresTab'; screen: 'Storefront'; params: { slug: string } }
  | { tab: 'MarketplaceTab'; screen: 'ProductDetail'; params: { idOrSlug: string } }
  | { tab: 'CartTab'; screen: 'Cart' };

export function parseMobileNotificationRoute(
  link: string | null | undefined,
): MobileNotificationRoute | null {
  if (!link || typeof link !== 'string') return null;
  const trimmed = link.trim();
  if (!trimmed.startsWith('/')) return null;

  const [pathPart = '', queryPart = ''] = trimmed.split('?');
  const path = pathPart.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(queryPart);

  const orderMatch = path.match(/^\/orders?\/([^/]+)$/);
  if (orderMatch?.[1]) {
    return { tab: 'AccountTab', screen: 'OrderDetail', params: { orderId: decodeURIComponent(orderMatch[1]) } };
  }
  if (path === '/orders') {
    const queryOrderId = params.get('id') || params.get('orderId');
    if (queryOrderId) {
      return { tab: 'AccountTab', screen: 'OrderDetail', params: { orderId: queryOrderId } };
    }
    return { tab: 'AccountTab', screen: 'Orders' };
  }
  if (path === '/sell' || path === '/seller' || path.startsWith('/seller/')) {
    const storeId = params.get('storeId') || undefined;
    const conversationId = params.get('conversationId') || undefined;
    const initialTab = params.get('tab') === 'chats' ? ('chats' as const) : undefined;
    const sellerParams = {
      ...(storeId ? { initialStoreId: storeId } : {}),
      ...(initialTab ? { initialTab } : {}),
      ...(conversationId ? { initialConversationId: conversationId } : {}),
    };
    return Object.keys(sellerParams).length > 0
      ? { tab: 'AccountTab', screen: 'SellerDashboard', params: sellerParams }
      : { tab: 'AccountTab', screen: 'SellerDashboard' };
  }
  const storeMatch = path.match(/^\/store\/([^/]+)$/);
  if (storeMatch?.[1]) {
    return { tab: 'StoresTab', screen: 'Storefront', params: { slug: decodeURIComponent(storeMatch[1]) } };
  }
  const productMatch = path.match(/^\/product\/([^/]+)$/);
  if (productMatch?.[1]) {
    return { tab: 'MarketplaceTab', screen: 'ProductDetail', params: { idOrSlug: decodeURIComponent(productMatch[1]) } };
  }
  if (path === '/cart') {
    return { tab: 'CartTab', screen: 'Cart' };
  }
  return null;
}

export function validateProfileUpdateInput(
  fullName: string,
  phone: string,
): { ok: true; fullName: string; phone: string | null } | { ok: false; error: string } {
  const cleanName = fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    return { ok: false, error: 'Full name must be between 2 and 80 characters.' };
  }
  const cleanPhone = phone.trim();
  if (cleanPhone.length > 0 && (cleanPhone.length < 6 || cleanPhone.length > 25)) {
    return { ok: false, error: 'Phone number must be between 6 and 25 characters.' };
  }
  return { ok: true, fullName: cleanName, phone: cleanPhone || null };
}

export function validatePasswordChangeInput(
  newPassword: string,
  confirmPassword: string,
): string | null {
  if (newPassword.length < 8) {
    return 'New password must be at least 8 characters.';
  }
  if (newPassword.length > 128) {
    return 'New password must be 128 characters or fewer.';
  }
  if (newPassword !== confirmPassword) {
    return 'Password confirmation does not match.';
  }
  return null;
}
