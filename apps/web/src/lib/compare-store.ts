/**
 * Shared compare-selection store (PRD 3.1: 2–4 products, side-by-side specs).
 *
 * The selection lives in localStorage under `esai_compare_v1`; every UI that
 * mutates it (product cards, PDP, the floating compare bar, /compare) syncs by
 * dispatching the `esai:compare-changed` window event after a write.
 */

export const COMPARE_KEY = 'esai_compare_v1';
export const COMPARE_CHANGED_EVENT = 'esai:compare-changed';
export const MAX_COMPARE = 4;

export function readCompareIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COMPARE_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

export function writeCompareIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(COMPARE_KEY, JSON.stringify(ids.slice(0, MAX_COMPARE)));
  window.dispatchEvent(new Event(COMPARE_CHANGED_EVENT));
}

/**
 * Toggle one product. Adding beyond MAX_COMPARE drops the OLDEST selections
 * first (matches the historical product-card behavior), so the bar always
 * reflects the freshest picks.
 */
export function toggleCompareId(productId: string): string[] {
  const ids = readCompareIds();
  if (ids.includes(productId)) {
    const next = ids.filter((id) => id !== productId);
    writeCompareIds(next);
    return next;
  }
  const next = [...ids, productId].slice(-MAX_COMPARE);
  writeCompareIds(next);
  return next;
}

export function clearCompareIds(): void {
  writeCompareIds([]);
}

/** Announce-friendly label for the floating bar / live region. */
export function compareCountLabel(count: number): string {
  if (count <= 0) return 'No products selected to compare';
  if (count === 1) return '1 product selected to compare';
  return `${count} products selected to compare`;
}

export function isEventName(value: Event | string): boolean {
  return (typeof value === 'string' ? value : value.type) === COMPARE_CHANGED_EVENT;
}
