/**
 * Shared compare-selection storage (localStorage `esai_compare_v1`).
 *
 * The selection is written by ProductCard / ProductDetail / the Platform AI
 * widget and consumed by /compare and the floating CompareTray. Centralizing
 * read/write here keeps the key, the 4-item cap, and the change event in one
 * place (Backlog #3: compare-bar persistence).
 */

export const COMPARE_STORAGE_KEY = 'esai_compare_v1';
export const COMPARE_CHANGED_EVENT = 'esai:compare-changed';
export const COMPARE_MAX_ITEMS = 4;

/** Reads the current compare selection (order preserved, max 4, IDs only). */
export function readCompareIds(storage: Storage | null = typeof window === 'undefined' ? null : window.localStorage): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(COMPARE_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, COMPARE_MAX_ITEMS);
  } catch {
    return [];
  }
}

/** Writes the selection (capped at 4) and notifies listeners. */
export function writeCompareIds(
  ids: string[],
  storage: Storage | null = typeof window === 'undefined' ? null : window.localStorage,
): string[] {
  const capped = ids.filter((id) => typeof id === 'string' && id.length > 0).slice(0, COMPARE_MAX_ITEMS);
  storage?.setItem(COMPARE_STORAGE_KEY, JSON.stringify(capped));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(COMPARE_CHANGED_EVENT));
  return capped;
}

/** Clears the selection and notifies listeners. */
export function clearCompare(storage: Storage | null = typeof window === 'undefined' ? null : window.localStorage): void {
  storage?.removeItem(COMPARE_STORAGE_KEY);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(COMPARE_CHANGED_EVENT));
}
