/**
 * Compact relative-time formatting for list rows (seller chats, orders).
 * Pure and injectable-clock for tests. English-only, short forms — designed
 * for 12pt list rows, not full sentences.
 */

export type TimeAgoClock = () => Date;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now" | "5m ago" | "3h ago" | "4d ago" | "12 Dec" (older than a week). */
export function formatTimeAgo(isoTimestamp: string, now: TimeAgoClock = () => new Date()): string {
  const then = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(then)) return '';
  const delta = now().getTime() - then;
  if (delta < 0) return 'just now';
  if (delta < MINUTE) return 'just now';
  if (delta < HOUR) return `${Math.floor(delta / MINUTE)}m ago`;
  if (delta < DAY) return `${Math.floor(delta / HOUR)}h ago`;
  if (delta < 7 * DAY) return `${Math.floor(delta / DAY)}d ago`;
  const d = new Date(then);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()] ?? ''}`;
}
