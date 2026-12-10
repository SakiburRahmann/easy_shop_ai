/**
 * Chat auto-scroll policy (audit D6, PR #295 fix list item 6).
 *
 * StoreChatModal used to scrollToEnd on EVERY content-size change and on
 * every messages.length change — a customer scrolled up reading history was
 * yanked to the bottom by background polls, realtime inserts they had not
 * reached yet, or mere row re-measures. Standard chat behavior (Telegram,
 * WhatsApp, iMessage) is: follow the live tail only while the reader is
 * already near it; never steal their scroll position.
 *
 * Pure functions only — the component owns the refs and effects.
 */

/**
 * While the user is within this distance of the bottom, new content may
 * auto-scroll. Large enough to survive small row re-measures while at the
 * tail, small enough that "scrolled up to read" is respected (a history
 * reader is usually hundreds of px away). 160px ≈ two message rows.
 */
export const NEAR_BOTTOM_THRESHOLD_PX = 160;

/**
 * True when the viewport is at (or within the threshold of) the bottom of a
 * scrollable chat list. All inputs are px from an RN scroll event:
 * - offsetY: contentOffset.y (0 = top)
 * - contentHeight: contentSize.height
 * - viewportHeight: layoutMeasurement.height
 *
 * Tolerates degenerate layouts (content shorter than the viewport means
 * "at the bottom" by definition — nothing to scroll).
 */
export function isNearChatBottom(opts: {
  offsetY: number;
  contentHeight: number;
  viewportHeight: number;
  thresholdPx?: number;
}): boolean {
  const threshold = opts.thresholdPx ?? NEAR_BOTTOM_THRESHOLD_PX;
  if (!Number.isFinite(opts.offsetY)) return false;
  const distanceFromBottom =
    opts.contentHeight - opts.viewportHeight - opts.offsetY;
  // content shorter than viewport => distance is negative => always "near"
  return distanceFromBottom <= threshold;
}
