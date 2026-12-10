/**
 * Chat polling policy (audit D4, PR #295 fix list item 4).
 *
 * StoreChatModal used to poll every 5s unconditionally WHILE also holding a
 * realtime subscription — pure battery/network waste when realtime is healthy,
 * and silently useless when realtime dies (no status callback, no backoff).
 *
 * Policy (mirrors the seller-side wiring in seller-chat-realtime.ts):
 * - Signed-in shopper with a SUBSCRIBED channel: no polling at all.
 * - Signed-in shopper while realtime is connecting/degraded: back off to 15s
 *   (covers guests' needs are different — they have NO realtime at all).
 * - Guest: realtime requires auth (RLS-visible rows only), so polling at 5s
 *   stays their transport. This is by design, not a defect (audit §4).
 *
 * Pure functions only — the component owns the effects, this owns the math.
 */

/** supabase-js v2 RealtimeChannel subscribe() statuses. */
export type ChatRealtimeStatus =
  | 'SUBSCRIBED'
  | 'CHANNEL_ERROR'
  | 'TIMED_OUT'
  | 'CLOSED';

/** Fallback poll cadence while a signed-in channel is not (yet) live. */
export const DEGRADED_POLL_MS = 15000;

/** Guest poll cadence — guests have no realtime, this IS their transport. */
export const GUEST_POLL_MS = 5000;

/** 0 means "polling suspended — realtime is the active transport". */
export function resolveChatPollIntervalMs(opts: {
  signedIn: boolean;
  realtimeSubscribed: boolean;
}): number {
  if (opts.signedIn && opts.realtimeSubscribed) return 0;
  return opts.signedIn ? DEGRADED_POLL_MS : GUEST_POLL_MS;
}

/** A status that means the channel is live and the poll can stand down. */
export function isRealtimeLive(status: string): boolean {
  return status === 'SUBSCRIBED';
}

/** A status that must flip the modal into its degraded fallback mode. */
export function isRealtimeDegraded(status: string): boolean {
  return (
    status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED'
  );
}
