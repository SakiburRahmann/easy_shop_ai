/**
 * First-party cookie/analytics consent ("Cookie consent and
 * accessible design").
 *
 * Honest by construction:
 * - Absent or junk value = UNDECIDED, and undecided is fail-closed for
 *   analytics: nothing leaves the browser until the visitor explicitly
 *   chooses. SSR and storage-disabled (private mode) also read as undecided.
 * - There is no implied consent: scrolling, closing nothing, or continuing
 *   to browse never grants anything. Only writeConsent('granted' | 'denied')
 *   from an explicit button press persists a choice.
 * - Denied is a real state, not a dark pattern: it disables first-party
 *   analytics events entirely (the only things this site tracks).
 *
 * Storage is injectable (same pattern as compare-storage) so node --test can
 * exercise every branch without a browser.
 */
export type ConsentChoice = 'granted' | 'denied';

export const CONSENT_STORAGE_KEY = 'esai_consent_v1';

/** Fired after an explicit choice is saved, so fixed UI (the storefront chat
 * bubble) can drop back down once the consent banner is gone. */
export const CONSENT_CHANGED_EVENT = 'esai-consent-change';

function defaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Reads the persisted choice; null = undecided (never inferred, never defaulted to granted). */
export function readConsent(storage: Storage | null = defaultStorage()): ConsentChoice | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CONSENT_STORAGE_KEY);
    return raw === 'granted' || raw === 'denied' ? raw : null;
  } catch {
    return null;
  }
}

/** Persists an explicit choice. Storage failures leave the visitor undecided (banner re-asks). */
export function writeConsent(choice: ConsentChoice, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {
    // Private-mode quota/seamless-iframe failures: stay undecided, fail closed.
  }
}

/** The single gate used by storefront analytics: only a persisted 'granted' allows events. */
export function analyticsAllowed(storage: Storage | null = defaultStorage()): boolean {
  return readConsent(storage) === 'granted';
}
