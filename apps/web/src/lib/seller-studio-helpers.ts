import { isSafeHttpOrRelativeUrl, isValidCategoryPair, type StoreDTO } from '@easyshop/shared';
import type { SellerNotificationDTO, ShippingProfileDTO } from './studio-api';

export function clampShippingProfile(profile: ShippingProfileDTO): ShippingProfileDTO {
  const flatRateCents = Math.max(0, Math.round(Number(profile.flatRateCents) || 0));
  const freeShippingThresholdCents =
    profile.freeShippingThresholdCents == null
      ? null
      : Math.max(0, Math.round(Number(profile.freeShippingThresholdCents) || 0));
  const taxRateBps = Math.max(0, Math.min(5000, Math.round(Number(profile.taxRateBps) || 0)));
  return {
    ...profile,
    name: profile.name.trim() || 'Standard Shipping',
    region: profile.region.trim() || 'Domestic',
    estimatedDays: profile.estimatedDays.trim() || '3–5 business days',
    flatRateCents,
    freeShippingThresholdCents,
    taxRateBps,
  };
}

export function markNotificationReadInList(
  notifications: SellerNotificationDTO[],
  id: string
): SellerNotificationDTO[] {
  return notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
}

export function markAllNotificationsReadInList(
  notifications: SellerNotificationDTO[]
): SellerNotificationDTO[] {
  return notifications.map((n) => (n.isRead ? n : { ...n, isRead: true }));
}

export function countUnreadNotifications(notifications: SellerNotificationDTO[]): number {
  return notifications.reduce((acc, n) => acc + (n.isRead ? 0 : 1), 0);
}

export function pickNextChatConversationId(
  currentId: string | null,
  conversationIds: string[]
): string | null {
  if (currentId && conversationIds.includes(currentId)) {
    return currentId;
  }
  return conversationIds[0] ?? null;
}

export function buildSellerAssistantWelcome(storeName: string): string {
  return `Hi! I'm your Seller Assistant AI for ${storeName}. Tell me what you want to change—for example: "Update hero headline for Winter Capsule" or "Create a 15% discount code WINTER15".`;
}


export function computeAnalyticsBarPct(revenueCents: number, maxDayRevCents: number): number {
  const safeVal = Number.isFinite(revenueCents) ? Math.max(0, revenueCents) : 0;
  const safeMax = Number.isFinite(maxDayRevCents) ? Math.max(0, maxDayRevCents) : 0;
  if (safeVal <= 0 || safeMax <= 0) return 4;
  return Math.min(100, Math.max(8, Math.round((safeVal / safeMax) * 100)));
}

export function formatTaxBpsPercent(bps: number): string {
  const clamped = Math.max(0, Math.min(5000, Math.round(Number(bps) || 0)));
  return `${(clamped / 100).toFixed(2)}%`;
}

// ---------------------------------------------------------------------------
// Store Settings draft (maintainer audit). Validation mirrors the server-side
// UpdateStoreSchema (packages/shared/src/schemas.ts) exactly — the client must
// never clamp, round or silently transform what the seller typed (anti-slop
// rule: honest validation with visible bounds, no silent corrections).
// ---------------------------------------------------------------------------

export interface StoreSettingsDraft {
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  subcategoryId: string;
  logoUrl: string;
  coverUrl: string;
  currency: string;
}

export type StoreSettingsErrors = Partial<Record<keyof StoreSettingsDraft, string>>;

const SETTINGS_NAME_MIN = 2;
const SETTINGS_NAME_MAX = 80;
const SETTINGS_TAGLINE_MAX = 160;
const SETTINGS_DESCRIPTION_MAX = 2000;

export const STORE_SETTINGS_LIMITS = {
  nameMin: SETTINGS_NAME_MIN,
  nameMax: SETTINGS_NAME_MAX,
  taglineMax: SETTINGS_TAGLINE_MAX,
  descriptionMax: SETTINGS_DESCRIPTION_MAX,
  /**
   * Canonical currency list — the ONE source both the settings module and the
   * creation wizard render from (S3-F: BDT added for the founder's market /
   * PRD Markets currency-configurability; the API contract accepts any
   * 3-letter code, this list is the product decision).
   */
  currencies: ['USD', 'EUR', 'GBP', 'BDT'] as const,
} as const;

export function storeSettingsDraftFromStore(store: StoreDTO): StoreSettingsDraft {
  return {
    name: store.name ?? '',
    tagline: store.tagline ?? '',
    description: store.description ?? '',
    categoryId: store.categoryId ?? '',
    subcategoryId: store.subcategoryId ?? '',
    logoUrl: store.logoUrl ?? '',
    coverUrl: store.coverUrl ?? '',
    currency: store.currency || 'USD',
  };
}

function validateStoreAssetUrl(value: string, label: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!isSafeHttpOrRelativeUrl(trimmed)) {
    return `${label} must be an http(s) or relative URL — data: and javascript: URLs are not allowed.`;
  }
  if (trimmed.length > 2048) {
    return `${label} must be 2048 characters or fewer (currently ${trimmed.length}).`;
  }
  return undefined;
}

export function validateStoreSettingsDraft(draft: StoreSettingsDraft): StoreSettingsErrors {
  const errors: StoreSettingsErrors = {};
  const name = draft.name.trim();
  if (name.length < SETTINGS_NAME_MIN) {
    errors.name = `Store name must be at least ${SETTINGS_NAME_MIN} characters (currently ${name.length}).`;
  } else if (name.length > SETTINGS_NAME_MAX) {
    errors.name = `Store name must be ${SETTINGS_NAME_MAX} characters or fewer (currently ${name.length}).`;
  }

  const tagline = draft.tagline.trim();
  if (tagline.length > SETTINGS_TAGLINE_MAX) {
    errors.tagline = `Tagline must be ${SETTINGS_TAGLINE_MAX} characters or fewer (currently ${tagline.length}).`;
  }

  const description = draft.description.trim();
  if (description.length > SETTINGS_DESCRIPTION_MAX) {
    errors.description = `Description must be ${SETTINGS_DESCRIPTION_MAX} characters or fewer (currently ${description.length}).`;
  }

  if (!draft.categoryId) {
    errors.categoryId = 'Pick a business category.';
  } else if (!draft.subcategoryId) {
    errors.subcategoryId = 'Pick a subcategory inside the selected category.';
  } else if (!isValidCategoryPair(draft.categoryId, draft.subcategoryId)) {
    errors.subcategoryId = 'That subcategory does not belong to the selected category.';
  }

  const currency = draft.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    errors.currency = 'Currency must be a 3-letter ISO code (for example USD, EUR, GBP).';
  } else if (!STORE_SETTINGS_LIMITS.currencies.includes(currency as (typeof STORE_SETTINGS_LIMITS.currencies)[number])) {
    errors.currency = `Currency must be one of: ${STORE_SETTINGS_LIMITS.currencies.join(', ')}.`;
  }

  const logoError = validateStoreAssetUrl(draft.logoUrl, 'Logo URL');
  if (logoError) errors.logoUrl = logoError;
  const coverError = validateStoreAssetUrl(draft.coverUrl, 'Cover URL');
  if (coverError) errors.coverUrl = coverError;

  return errors;
}

export function countStoreSettingsChanges(draft: StoreSettingsDraft, store: StoreDTO): number {
  const patch = buildStoreSettingsPatch(draft, store);
  return patch ? Object.keys(patch).length : 0;
}

/**
 * Diff-only patch: returns only the fields that genuinely changed after
 * trimming, or null when the draft is clean (Save stays disabled). Removal of
 * a logo/cover is expressed as `logoUrl: ''` / `coverUrl: ''` (the server
 * schema allows the empty string and every consumer treats '' as "no image").
 */
export function buildStoreSettingsPatch(
  draft: StoreSettingsDraft,
  store: StoreDTO
): Partial<{
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  subcategoryId: string;
  logoUrl: string;
  coverUrl: string;
  currency: string;
}> | null {
  const next: Partial<{
    name: string;
    tagline: string;
    description: string;
    categoryId: string;
    subcategoryId: string;
    logoUrl: string;
    coverUrl: string;
    currency: string;
  }> = {};

  const name = draft.name.trim();
  if (name !== (store.name ?? '')) next.name = name;
  const tagline = draft.tagline.trim();
  if (tagline !== (store.tagline ?? '')) next.tagline = tagline;
  const description = draft.description.trim();
  if (description !== (store.description ?? '')) next.description = description;
  if (draft.categoryId !== (store.categoryId ?? '')) next.categoryId = draft.categoryId;
  if (draft.subcategoryId !== (store.subcategoryId ?? '')) next.subcategoryId = draft.subcategoryId;
  const logoUrl = draft.logoUrl.trim();
  if (logoUrl !== (store.logoUrl ?? '')) next.logoUrl = logoUrl;
  const coverUrl = draft.coverUrl.trim();
  if (coverUrl !== (store.coverUrl ?? '')) next.coverUrl = coverUrl;
  const currency = draft.currency.trim().toUpperCase();
  if (currency !== (store.currency ?? '')) next.currency = currency;

  return Object.keys(next).length > 0 ? next : null;
}
