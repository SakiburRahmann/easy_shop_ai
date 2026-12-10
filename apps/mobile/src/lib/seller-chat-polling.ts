/**
 * Seller-side chat polling policy (D4 parity for the seller dashboard).
 *
 * The seller dashboard went realtime in audit D3 (PR #309), but the
 * subscriptions' onStatus callback was never consumed by this screen and no
 * fallback poll existed: a silent CHANNEL_ERROR / TIMED_OUT (background
 * suspension, network switch, Phoenix rejoin give-up) left the chats list
 * and the open transcript stale until the next manual tab switch — exactly
 * the D4 bug class StoreChatModal was fixed for (PR #330).
 *
 * Policy (the seller is always signed-in — no guest case exists here):
 * - SUBSCRIBED: polling fully suspended (0) — realtime is the transport.
 * - Connecting / degraded / never-connected: 15s fallback poll, using the
 *   shared DEGRADED_POLL_MS from chat-polling.ts so both surfaces stay in
 *   sync if the backoff is ever retuned.
 * - A live transition after a dark period triggers a catch-up refetch so
 *   events missed while dark are not lost until the next poll.
 *
 * Pure functions only — the screen owns the effects, this owns the math.
 */
import { DEGRADED_POLL_MS, isRealtimeDegraded, isRealtimeLive } from './chat-polling';

export interface RealtimeFlags {
  /** Channel is SUBSCRIBED — realtime is the active transport. */
  live: boolean;
  /** Channel errored / timed out / closed — surface the quiet banner. */
  degraded: boolean;
}

/** Before the first status callback: not live (so poll), not alarming. */
export const INITIAL_REALTIME_FLAGS: RealtimeFlags = { live: false, degraded: false };

/**
 * Fold one channel status into the flags. Transient statuses (CONNECTING and
 * any unknown string) keep the previous flags: a reconnect attempt after
 * CHANNEL_ERROR must not clear the degraded banner until it actually succeeds.
 */
export function nextRealtimeFlags(prev: RealtimeFlags, status: string): RealtimeFlags {
  if (isRealtimeLive(status)) return { live: true, degraded: false };
  if (isRealtimeDegraded(status)) return { live: false, degraded: true };
  return prev;
}

/** True when this status is the first live one after a dark period. */
export function shouldCatchUp(prev: RealtimeFlags, status: string): boolean {
  return !prev.live && isRealtimeLive(status);
}

/** Chats-list poll cadence: 0 while live, DEGRADED_POLL_MS otherwise. */
export function resolveSellerChatsPollMs(flags: RealtimeFlags): number {
  return flags.live ? 0 : DEGRADED_POLL_MS;
}

/** Open-transcript poll cadence: nothing to poll when no conversation is open. */
export function resolveSellerTranscriptPollMs(opts: {
  conversationOpen: boolean;
  flags: RealtimeFlags;
}): number {
  if (!opts.conversationOpen) return 0;
  return opts.flags.live ? 0 : DEGRADED_POLL_MS;
}
