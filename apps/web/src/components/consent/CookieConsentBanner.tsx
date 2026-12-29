'use client';

import { useEffect, useState } from 'react';
import { CONSENT_CHANGED_EVENT, readConsent, writeConsent, type ConsentChoice } from '@/lib/consent';

/**
 * Cookie consent banner. The key detail is that declining is REAL: the
 * storefront analytics gate reads the
 * same storage, so "Decline" disables first-party events entirely, and
 * undecided visitors emit nothing even before a choice).
 *
 * Honesty rules pinned here:
 * - No implied consent: no dismiss-X, no scroll-to-accept, no pre-ticked
 *   anything. Exactly two explicit choices, same size, same prominence.
 * - The copy states precisely what is tracked (first-party product/page
 *   analytics hitting our own API) and that nothing is sent before the
 *   choice — no vague "we value your privacy" filler.
 * - z-30 sits below the chat FAB (z-50) and contact float (z-40) so both
 *   stay reachable; buttons are left-aligned and never hidden behind them.
 * - Only Tailwind zinc tokens — no raw hex (RFC-005), no gradients,
 *   no fake-liveness animation (design prohibitions).
 */
export default function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Decided visitors (either choice) never see the banner again.
    setVisible(readConsent() === null);
  }, []);

  if (!visible) return null;

  const decide = (choice: ConsentChoice) => {
    writeConsent(choice);
    setVisible(false);
    // Anything docked above this banner (the storefront chat bubble) re-measures
    // after the banner is gone.
    window.requestAnimationFrame(() => window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT)));
  };

  return (
    <div
      role="region"
      aria-label="Cookie and analytics consent"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-700 bg-zinc-900/95 text-zinc-50 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="text-sm leading-snug text-zinc-200">
          We use first-party analytics to learn which products and pages actually help
          sellers — counts of page views, product views, carts and checkouts, sent only to
          our own servers. Nothing is sent before you choose, and declining turns analytics
          off completely. No ads, no third-party trackers.
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decide('denied')}
            className="min-h-11 rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium text-zinc-100 transition-colors hover:bg-zinc-800"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => decide('granted')}
            className="min-h-11 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-zinc-900 transition-colors hover:bg-zinc-100"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
