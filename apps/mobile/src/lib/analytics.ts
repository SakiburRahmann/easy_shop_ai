import { apiPost, getOrCreateGuestToken } from './api';

/**
 * Storefront analytics events mirror the server's TrackEventSchema
 * (apps/api/src/routes/leads.ts): storeId UUID, a stable sessionId and an
 * allowed eventType are all required, otherwise the Worker rejects the call
 * with 400 and the event is silently lost.
 *
 * Why this matters (parity bug this module fixes): `store_analytics_events`
 * powers the seller's Live View, traffic counts and the customer's
 * "recently viewed" rail (GET /me/recently-viewed filters product_view rows
 * by user_id). Mobile traffic never showed up because the old payload was
 * missing the required sessionId.
 */
export const STORE_EVENT_TYPES = [
  'page_view',
  'product_view',
  'add_to_cart',
  'checkout_start',
  'purchase',
  'chat_start',
] as const;

export type StoreEventType = (typeof STORE_EVENT_TYPES)[number];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StoreEventInput {
  storeId: string;
  eventType: StoreEventType;
  productId?: string;
  path?: string;
  metadata?: Record<string, unknown>;
}

export interface StoreEventPayload {
  storeId: string;
  sessionId: string;
  eventType: StoreEventType;
  path: string;
  productId?: string;
  metadata: Record<string, unknown>;
}

/**
 * Build the request body for POST /analytics/track.
 * Returns null when the input cannot satisfy the server contract
 * (non-UUID storeId) so callers skip the network call entirely instead of
 * guaranteeing a 400.
 */
export function buildStoreEventPayload(
  input: StoreEventInput,
  sessionId: string
): StoreEventPayload | null {
  if (!UUID_PATTERN.test(input.storeId)) return null;
  if (input.productId && !UUID_PATTERN.test(input.productId)) return null;
  return {
    storeId: input.storeId,
    sessionId: sessionId.slice(0, 120),
    eventType: input.eventType,
    path: input.path && input.path.length <= 240 ? input.path : '/',
    ...(input.productId ? { productId: input.productId } : {}),
    metadata: input.metadata ?? {},
  };
}

export type StoreEventPoster = typeof apiPost;
export type SessionIdProvider = () => Promise<string>;

/**
 * Fire-and-forget store event. Analytics must never break the shopping
 * journey: every failure mode (validation, network, poster throwing) is
 * swallowed after logging nothing sensitive.
 *
 * `sessionIdProvider` and `poster` are injectable so unit tests can run in
 * plain Node without AsyncStorage / fetch.
 */
export async function trackStoreEvent(
  input: StoreEventInput,
  poster: StoreEventPoster = apiPost,
  sessionIdProvider: SessionIdProvider = getOrCreateGuestToken
): Promise<void> {
  try {
    const sessionId = await sessionIdProvider();
    const payload = buildStoreEventPayload(input, sessionId);
    if (!payload) return;
    await poster('/analytics/track', payload);
  } catch {
    // Non-blocking analytics telemetry
  }
}
