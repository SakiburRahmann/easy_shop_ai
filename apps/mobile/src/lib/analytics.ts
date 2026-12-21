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
 *
 * Contact-click dimension (OWNER-BIZSITE-PARITY residual "mobile storefront
 * contact-float parity"): `contact_click` is an EXPLICIT enum member — a
 * WhatsApp/Messenger tap never masquerades as `chat_start` (the chat FAB
 * keeps its own semantic). The channel is a typed dimension in metadata
 * JSONB, not a stringly free-for-all: only the closed channel set below is
 * ever sent, mirroring the web emitter shipped in #509. NOTE: the server
 * half lives at POST /analytics/track (leads.ts) whose eventType enum must
 * admit `contact_click` — this module and that schema move together, so a
 * mobile tap can never be 400-dropped at the sink while the same event from
 * the web storefront (/analytics/events, stores.ts) is accepted.
 *
 * Consent note: the web storefront gates every event behind the cookie
 * banner (#499) because browsers store identifiers; this native client has
 * no cookie-consent surface and its first-party events (page_view et al)
 * have always flowed, so contact taps keep the same semantics as every
 * other event here — consistent within the platform, no dark-pattern
 * asymmetry either way.
 */
export const STORE_EVENT_TYPES = [
  'page_view',
  'product_view',
  'add_to_cart',
  'checkout_start',
  'purchase',
  'chat_start',
  'contact_click',
] as const;

export type StoreEventType = (typeof STORE_EVENT_TYPES)[number];

/** Closed set of storefront contact channels. Anything outside is dropped, never repaired. */
export const CONTACT_CHANNELS = [
  'whatsapp',
  'messenger',
  'phone',
  'social',
  'maps',
  'directions',
] as const;

export type StorefrontContactChannel = (typeof CONTACT_CHANNELS)[number];

export interface ContactClickDetails {
  channel: StorefrontContactChannel;
  /** Social platform name (instagram/facebook/x/youtube/linkedin); only read when channel='social'. */
  platform?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StoreEventInput {
  storeId: string;
  eventType: StoreEventType;
  productId?: string;
  path?: string;
  metadata?: Record<string, unknown>;
  /** Contact-click dimension; only read when eventType is 'contact_click'. */
  contact?: ContactClickDetails;
}

/**
 * Pure metadata shaper for contact clicks — byte-for-byte the web contract
 * (apps/web/src/lib/storefront-analytics.ts buildContactClickMetadata):
 * returns undefined unless the details name a real channel; social taps may
 * carry a truncated platform tag. Exported for contract tests — the API caps
 * metadata at 2KB regardless (capMetadata), but the client still sends the
 * minimum: two short strings.
 */
export function buildContactClickMetadata(
  details?: ContactClickDetails,
): Record<string, string> | undefined {
  if (!details) return undefined;
  const channel = typeof details.channel === 'string' ? details.channel : '';
  if (!(CONTACT_CHANNELS as readonly string[]).includes(channel)) return undefined;
  const meta: Record<string, string> = { channel };
  if (details.channel === 'social' && typeof details.platform === 'string' && details.platform.trim()) {
    meta.platform = details.platform.trim().slice(0, 24);
  }
  return meta;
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
    const metadata =
      input.eventType === 'contact_click' ? buildContactClickMetadata(input.contact) : input.metadata;
    const sessionId = await sessionIdProvider();
    const payload = buildStoreEventPayload({ ...input, metadata: metadata ?? {} }, sessionId);
    if (!payload) return;
    await poster('/analytics/track', payload);
  } catch {
    // Non-blocking analytics telemetry
  }
}
