/**
 * Off-platform contact deep links for seller storefronts — the mobile
 * counterpart of the web `apps/web/src/lib/store-contact-links.ts` helpers
 * shipped in PR #485. This closes the OWNER-BIZSITE-PARITY residual
 * "mobile storefront render parity for the contact float": a store that
 * configures WhatsApp/Messenger renders the same floating buttons on the
 * native storefront as it does on the web one.
 *
 * Honesty rule (identical to web): a null/empty/invalid channel yields null —
 * callers render NOTHING. The platform never fabricates a contact method the
 * seller did not configure (same anti-slop class as #463/#471).
 *
 * Formats (validated at the API boundary by UpdateStoreSchema; these helpers
 * re-verify defensively because they build external URLs from DB strings):
 * - whatsappPhone: E.164 `^\+[1-9]\d{6,14}$` → https://wa.me/<digits>?text=<greeting>
 *   (wa.me takes digits only; the greeting names the store — the same prefill
 *   pattern Shopify chat widgets use, so the seller gets context in the first
 *   message).
 * - messengerUsername: `^[A-Za-z0-9.\-]{5,50}$` → https://m.me/<username>.
 *
 * On React Native both targets are plain https URLs: Linking.openURL hands
 * them to the OS, which opens the native app when installed and falls back to
 * the browser otherwise — no LSApplicationQueriesSchemes allowlist needed
 * because we never call canOpenURL.
 */

const E164_RE = /^\+[1-9]\d{6,14}$/;
const MESSENGER_USERNAME_RE = /^[A-Za-z0-9.-]{5,50}$/;

/** "Hi <store>! ..." prefill, URL-encoded for the wa.me text parameter. */
function buildPrefilledGreeting(storeName: string): string {
  const name = storeName.trim() || 'there';
  return encodeURIComponent(`Hi ${name}! I have a question about your store.`);
}

export function buildWhatsAppDeepLink(
  whatsappPhone: string | null | undefined,
  storeName: string
): string | null {
  const phone = (whatsappPhone ?? '').trim();
  if (!E164_RE.test(phone)) return null;
  const digits = phone.slice(1); // strip the leading '+' — wa.me takes digits only
  return `https://wa.me/${digits}?text=${buildPrefilledGreeting(storeName)}`;
}

export function buildMessengerDeepLink(
  messengerUsername: string | null | undefined
): string | null {
  const username = (messengerUsername ?? '').trim();
  if (!MESSENGER_USERNAME_RE.test(username)) return null;
  return `https://m.me/${encodeURIComponent(username)}`;
}

export type StoreContactLink = { kind: 'whatsapp' | 'messenger'; href: string };

/** Both configured channels in render order (Messenger above WhatsApp — the
 * WhatsApp float is the primary/off-primary CTA, matching platform norms). */
export function buildStoreContactLinks(store: {
  whatsappPhone?: string | null;
  messengerUsername?: string | null;
  name: string;
}): StoreContactLink[] {
  const links: StoreContactLink[] = [];
  const messenger = buildMessengerDeepLink(store.messengerUsername);
  if (messenger) links.push({ kind: 'messenger', href: messenger });
  const whatsapp = buildWhatsAppDeepLink(store.whatsappPhone, store.name);
  if (whatsapp) links.push({ kind: 'whatsapp', href: whatsapp });
  return links;
}
