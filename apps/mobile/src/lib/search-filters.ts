/**
 * Defensive sanitizers for price filter bounds entering the mobile search
 * screen (route params from Platform AI navigation actions, deep links, or
 * push links).
 *
 * Root-cause note (baseline, maintainer): the API planner once shipped zero price
 * bounds as hard filters, which web fixed at the source (PR #307). The mobile
 * search screen takes `route.params.maxPriceCents` at face value, so a zero
 * bound (regression, third-party action producer, or crafted deep link) would
 * still land on an eternally-empty results page. This module keeps invalid
 * bounds out of the filter state at the boundary so the failure class is
 * closed client-side too.
 */

/**
 * Accept a positive finite price bound; reject everything else as `undefined`
 * ("no filter"). `0`, negatives, NaN, Infinity and non-numbers all mean "not a
 * usable bound", never "free-only".
 */
export function sanitizePriceFilterCents(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (value <= 0) return undefined;
  return Math.round(value);
}
