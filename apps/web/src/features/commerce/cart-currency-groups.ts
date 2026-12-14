import type { CartDTO } from '@easyshop/shared';
import { normalizeCurrency } from './format';

export interface CurrencyTotals {
  /** Normalized ISO-4217 code the amounts in this bucket are denominated in. */
  currency: string;
  subtotalCents: number;
  /** Store-level discounts already inside `totalCents` (API-computed). */
  discountCents: number;
  /** Client-side promo codes, attributed per store. */
  promoCents: number;
  shippingCents: number;
  taxCents: number;
  /** Sum of the store-group totals (store-level discount already applied). */
  totalCents: number;
  /** What the shopper actually pays in this currency: total minus promo codes. */
  netTotalCents: number;
}

/** Unique normalized currencies across the cart's store groups, in group order. */
export function cartCurrencies(cart: Pick<CartDTO, 'stores'>): string[] {
  const seen: string[] = [];
  for (const group of cart.stores) {
    const code = normalizeCurrency(group.store.currency);
    if (!seen.includes(code)) seen.push(code);
  }
  return seen;
}

/** True when the cart spans stores that charge in different currencies. */
export function hasMixedCurrencies(cart: Pick<CartDTO, 'stores'>): boolean {
  return cartCurrencies(cart).length > 1;
}

/**
 * Per-currency rollup of the cart. Money in a multi-currency cart must never
 * be summed across currencies (MKT-02): `cart.totals` is a raw cross-store
 * sum, so a cart spanning a USD store and a BDT store displayed one fake
 * USD-branded number everywhere, including the checkout "Pay" button. This
 * rebuilds the numbers from the per-store groups, which each carry their
 * store's currency, and keeps buckets in first-appearance order.
 *
 * Single-currency carts are untouched by the callers (they keep the existing
 * global summary), so this only changes what the mixed case displays.
 */
export function groupCartTotalsByCurrency(
  cart: Pick<CartDTO, 'stores'>,
  promoDiscountByStore: Record<string, number> = {},
): CurrencyTotals[] {
  const order: string[] = [];
  const buckets = new Map<string, CurrencyTotals>();
  for (const group of cart.stores) {
    const currency = normalizeCurrency(group.store.currency);
    let bucket = buckets.get(currency);
    if (!bucket) {
      bucket = {
        currency,
        subtotalCents: 0,
        discountCents: 0,
        promoCents: 0,
        shippingCents: 0,
        taxCents: 0,
        totalCents: 0,
        netTotalCents: 0,
      };
      buckets.set(currency, bucket);
      order.push(currency);
    }
    bucket.subtotalCents += group.subtotalCents;
    bucket.discountCents += group.discountCents;
    bucket.shippingCents += group.shippingCents;
    bucket.taxCents += group.taxCents;
    bucket.totalCents += group.totalCents;
    const promo = promoDiscountByStore[group.store.id];
    if (typeof promo === 'number' && Number.isFinite(promo) && promo > 0) bucket.promoCents += promo;
  }
  for (const bucket of buckets.values()) {
    bucket.netTotalCents = Math.max(0, bucket.totalCents - bucket.promoCents);
  }
  return order.map((code) => buckets.get(code)!);
}
