import { apiPost } from './api-client';
import { analyticsAllowed } from './consent';

/**
 * Fire-and-forget storefront analytics event (G0-2 funnel integrity).
 *
 * Lives outside `studio-api.ts` on purpose: storefront routes (product detail,
 * store page, checkout) only need to POST one tiny event, and importing it
 * from the 940-line seller dashboard API module dragged the entire seller API
 * graph (sellerApi, DTO mappers, abandoned-cart grouping helpers, ...) into
 * routes that never render a seller surface — measured at ~7KB+ on /product
 * first-load JS against its RFC-004 budget. Keep this module standalone:
 * nothing here may import studio-api, supabase, or any heavy lib.
 *
 * Consent gate (owner 09:28Z residual): analyticsAllowed() is the ONLY
 * permission this event needs, and it is checked BEFORE the network sink —
 * undecided or denied visitors emit nothing, ever (pinned by contract test).
 *
 * Contact-click dimension (owner 09:28Z residual "contact-click analytics"):
 * `contact_click` is an EXPLICIT enum member — a WhatsApp/Messenger/phone/
 * social/maps tap never masquerades as `chat_start` (the chat FAB keeps its
 * own semantic). The channel is a typed dimension in metadata JSONB, not a
 * stringly free-for-all: only the closed channel set below is ever sent, and
 * `platform` rides along only for social taps. Every emitter passes through
 * the same consent gate above, so a denied visitor's contact taps stay
 * equally unmeasured — no dark-pattern asymmetry.
 */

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

export type StorefrontEventType =
  | 'page_view'
  | 'product_view'
  | 'add_to_cart'
  | 'checkout_start'
  | 'contact_click';

/**
 * Pure metadata shaper for contact clicks. Returns undefined unless the
 * details name a real channel; social taps may carry a truncated platform
 * tag. Exported for contract tests — the API caps metadata at 2KB regardless
 * (capMetadata), but the client still sends the minimum: two short strings.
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

export async function trackStorefrontEvent(payload: {
  storeId: string;
  productId?: string;
  eventType: StorefrontEventType;
  path?: string;
  /** Contact-click dimension; only read when eventType is 'contact_click'. */
  contact?: ContactClickDetails;
}) {
  if (!analyticsAllowed()) return;
  const metadata =
    payload.eventType === 'contact_click' ? buildContactClickMetadata(payload.contact) : undefined;
  try {
    await apiPost('/analytics/events', {
      storeId: payload.storeId,
      productId: payload.productId,
      eventType: payload.eventType,
      path: payload.path,
      ...(metadata ? { metadata } : {}),
    });
  } catch {
    // Non-blocking
  }
}
