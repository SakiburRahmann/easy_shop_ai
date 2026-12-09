import type { CartItemDTO } from '@easyshop/shared';

export interface FreeShippingProgress {
  /** Share of the threshold already in the cart, as a whole number 0–100. */
  percent: number;
  /** What is still missing from the threshold; 0 once unlocked. */
  remainingCents: number;
  unlocked: boolean;
}

/**
 * Progress towards a store's free-shipping threshold.
 *
 * Mirrors the pricing rule in @easyshop/shared `priceCart`: shipping is free
 * once the (discounted) subtotal reaches the threshold. `subtotalCents` should
 * therefore be the subtotal after promo codes, not the raw line total.
 */
export function freeShippingProgress(subtotalCents: number, thresholdCents: number): FreeShippingProgress {
  const subtotal = Math.max(0, Math.trunc(subtotalCents));
  const threshold = Math.max(1, Math.trunc(thresholdCents));
  if (subtotal >= threshold) {
    return { percent: 100, remainingCents: 0, unlocked: true };
  }
  if (subtotal === 0) {
    return { percent: 0, remainingCents: threshold, unlocked: false };
  }
  // A bar that looks full while shipping is still charged is a lie, so an
  // incomplete bar tops out at 99; anything already in the cart shows a start.
  const percent = Math.min(99, Math.max(1, Math.round((subtotal / threshold) * 100)));
  return { percent, remainingCents: threshold - subtotal, unlocked: false };
}

/**
 * Whether a rectangle (from getBoundingClientRect) is completely out of the
 * viewport. Drives the cart's mobile checkout bar: the docked bar is shown
 * only while the inline Checkout link is entirely above or below the screen,
 * so the shopper never sees two checkout buttons at once.
 */
export function isOutsideViewport(top: number, bottom: number, viewportHeight: number): boolean {
  if (viewportHeight <= 0) return false;
  return bottom <= 0 || top >= viewportHeight;
}

/**
 * Cart availability (task: checkout with items from draft/suspended stores).
 *
 * GET /cart marks every line whose product or store is no longer active with
 * `unavailable` — the server-side truth from the same policy the checkout 409
 * backstop uses. The cart surfaces unavailability IN PLACE (Amazon pattern)
 * instead of letting the buyer hit a dead-end at submit.
 */
export interface UnavailableCartItem {
  id: string;
  title: string;
  storeId: string;
  reason: 'inactive_product' | 'inactive_store';
}

export function selectUnavailableCartItems(items: CartItemDTO[]): UnavailableCartItem[] {
  return items
    .filter((item) => item.unavailable === 'inactive_product' || item.unavailable === 'inactive_store')
    .map((item) => ({
      id: item.id,
      title: item.product.title || 'An item in your cart',
      storeId: item.storeId,
      reason: item.unavailable!,
    }));
}

export function cartHasUnavailableItems(items: CartItemDTO[]): boolean {
  return items.some((item) => item.unavailable === 'inactive_product' || item.unavailable === 'inactive_store');
}

/** One sentence naming the first unavailable lines — used on cart + checkout. */
export function cartUnavailabilityNotice(items: CartItemDTO[]): string | null {
  const unavailable = selectUnavailableCartItems(items);
  if (unavailable.length === 0) return null;
  const named = unavailable.slice(0, 2).map((u) => `"${u.title}"`);
  const rest = unavailable.length - named.length;
  const list = `${named.join(' and ')}${rest > 0 ? ` and ${rest} more item${rest === 1 ? '' : 's'}` : ''}`;
  return `${list} ${unavailable.length === 1 ? 'is' : 'are'} no longer available. Remove ${unavailable.length === 1 ? 'it' : 'them'} to continue with checkout.`;
}
