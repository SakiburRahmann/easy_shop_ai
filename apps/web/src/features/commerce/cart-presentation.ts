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
