/**
 * Store-creation wizard helpers — pure decision/label logic (maintainer audit
 * S2-B / S3-F).
 *
 * S2-B (non-atomic create): `handleFinish` is a two-call flow (createStore ->
 * saveWebsite). The API's createStore already persists the store AND a
 * default-AST website row, so when saveWebsite fails the store EXISTS — and a
 * naive retry re-calls createStore, which the API answers with
 * 409 SLUG_TAKEN, leaving the seller stuck with an error and no published
 * template. The component owns the session-scoped resume (remember the
 * created store, retry saveWebsite only); this module owns the error
 * guidance that tells the seller which state they are in and how to recover.
 *
 * S3-F (currency honesty): the wizard's currency list is data-driven from the
 * canonical `STORE_SETTINGS_LIMITS.currencies` (seller-studio-helpers) so the
 * wizard and the settings module can never drift apart; symbols are
 * display-only labels, the stored value is the ISO code the API expects.
 */
import { STORE_SETTINGS_LIMITS } from './seller-studio-helpers';

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  BDT: '৳',
};

export interface WizardCurrencyOption {
  code: string;
  label: string;
}

export function wizardCurrencyOptions(): WizardCurrencyOption[] {
  return STORE_SETTINGS_LIMITS.currencies.map((code) => ({
    code,
    label: CURRENCY_SYMBOLS[code] ? `${code} (${CURRENCY_SYMBOLS[code]})` : code,
  }));
}

/**
 * Map a failed createStore call to honest, actionable guidance. SLUG_TAKEN
 * ("already taken" in the API message) means either another owner owns the
 * slug, or a previous attempt created the store outside this wizard session
 * (timeout after the create succeeded, two tabs) — both recoverable, so say
 * how. Any other message passes through unchanged; an empty message falls
 * back to the wizard's generic line.
 */
export function friendlyStoreCreateError(rawMessage: string, slug: string): string {
  if (rawMessage.includes('already taken')) {
    return `Store slug "${slug}" is already taken — pick a different slug, or if this is a store you created a moment ago, open it from your seller dashboard to finish template setup there.`;
  }
  return rawMessage || 'Could not create store';
}
