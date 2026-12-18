/**
 * Pure view helpers for the seller recovery (abandoned carts) and quote
 * management surfaces. Extracted so node tests can cover the honest-state
 * logic: relative age, item summaries, and the quote terminal-state guard.
 *
 * Honesty rules (loop 2026-12-18 02:00 survey):
 * - A guest cart has no notification path (the nudge endpoint only notifies
 *   cart.user_id), so guests must render as "no account to notify" — never
 *   as a nudge the seller believes was delivered.
 * - An accepted quote is terminal: respond controls lock so the recorded
 *   price and response stay exactly as sent.
 */

export interface AbandonedItemLine {
  title: string;
  qty: number;
}

/**
 * Relative age for an abandoned cart / quote request timestamp.
 * Returns null for missing, malformed, or future-dated timestamps —
 * a future date is clock skew, not "abandoned X ago", so no label at all.
 */
export function formatAbandonedAge(
  iso: string | null | undefined,
  now: Date = new Date()
): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const diffMs = now.getTime() - t;
  if (diffMs < 0) return null;
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * One-line item summary for an abandoned cart, e.g.
 * "Meridian Wool Coat x2 + Canvas Tote +1 more".
 * - duplicate product titles across cart_item rows merge (qty sums)
 * - at most `cap` titles render; the rest collapse into "+N more"
 *   (N counts distinct remaining titles, matching the line-count
 *   convention recovery tools like Klaviyo use)
 * - blank titles and non-positive quantities are dropped, never guessed
 */
export function summarizeAbandonedItems(
  lines: AbandonedItemLine[],
  cap = 2
): string {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const merged = new Map<string, number>();
  for (const line of lines) {
    const title = typeof line?.title === 'string' ? line.title.trim() : '';
    if (!title) continue;
    const qty =
      Number.isFinite(line?.qty) && Number(line.qty) > 0 ? Math.floor(Number(line.qty)) : 1;
    merged.set(title, (merged.get(title) ?? 0) + qty);
  }
  const titles = Array.from(merged.entries());
  if (titles.length === 0) return '';
  const shown = titles
    .slice(0, Math.max(1, cap))
    .map(([title, qty]) => (qty > 1 ? `${title} x${qty}` : title));
  const rest = titles.length - shown.length;
  return rest > 0 ? `${shown.join(' + ')} +${rest} more` : shown.join(' + ');
}

/**
 * A quote the buyer has acted on is terminal — an accepted quote has the
 * committed price and response recorded, and a converted quote became an
 * order; respond controls must not render for either. Every other status
 * (requested / quoted / declined / unknown) stays editable: revising a quote
 * or re-opening a declined one is legitimate.
 */
export function isQuoteRespondLocked(status: string): boolean {
  return status === 'accepted' || status === 'converted';
}
