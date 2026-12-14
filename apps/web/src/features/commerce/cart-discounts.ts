/**
 * Pure helpers for per-store promo code persistence and summary math shared
 * between `/cart` and `/checkout`.
 */

export const CART_DISCOUNTS_STORAGE_KEY = 'esai_cart_discounts_v1';

export interface PromoDiscountState {
  status: 'idle' | 'checking' | 'valid' | 'invalid';
  message?: string;
  code?: string;
  discountCents?: number;
}

export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function readStoredPromoCodes(
  storage?: Pick<Storage, 'getItem'> | null,
): Record<string, string> {
  const target = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
  if (!target) return {};
  try {
    const raw = target.getItem(CART_DISCOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const next: Record<string, string> = {};
    for (const [storeId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof storeId !== 'string' || typeof value !== 'string') continue;
      const code = normalizePromoCode(value);
      if (storeId && code) next[storeId] = code;
    }
    return next;
  } catch {
    return {};
  }
}

export function writeStoredPromoCodes(
  codes: Record<string, string>,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null,
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
  if (!target) return;
  const cleaned: Record<string, string> = {};
  for (const [storeId, value] of Object.entries(codes)) {
    const code = normalizePromoCode(value);
    if (storeId && code) cleaned[storeId] = code;
  }
  try {
    if (Object.keys(cleaned).length === 0) {
      target.removeItem(CART_DISCOUNTS_STORAGE_KEY);
    } else {
      target.setItem(CART_DISCOUNTS_STORAGE_KEY, JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function clearStoredPromoCodes(
  storage?: Pick<Storage, 'removeItem'> | null,
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
  if (!target) return;
  try {
    target.removeItem(CART_DISCOUNTS_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/** Valid promo cents keyed by store id — the per-store attribution the
 * multi-currency rollup (cart-currency-groups) needs. */
export function validPromoCentsByStore(
  storeIds: string[],
  discounts: Record<string, PromoDiscountState | undefined>,
): Record<string, number> {
  const byStore: Record<string, number> = {};
  for (const storeId of storeIds) {
    const entry = discounts[storeId];
    if (entry?.status !== 'valid') continue;
    const cents = typeof entry.discountCents === 'number' && Number.isFinite(entry.discountCents)
      ? Math.max(0, entry.discountCents)
      : 0;
    if (cents > 0) byStore[storeId] = cents;
  }
  return byStore;
}

export function sumValidDiscountCents(
  storeIds: string[],
  discounts: Record<string, PromoDiscountState | undefined>,
): number {
  return Object.values(validPromoCentsByStore(storeIds, discounts)).reduce((sum, cents) => sum + cents, 0);
}

export function calculateCartNetPayableCents(
  cartTotalCents: number,
  extraPromoDiscountCents: number,
): number {
  const base = Number.isFinite(cartTotalCents) ? cartTotalCents : 0;
  const extra = Number.isFinite(extraPromoDiscountCents) ? Math.max(0, extraPromoDiscountCents) : 0;
  return Math.max(0, base - extra);
}
