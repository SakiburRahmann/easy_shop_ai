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
 */
export async function trackStorefrontEvent(payload: {
  storeId: string;
  productId?: string;
  eventType: 'page_view' | 'product_view' | 'add_to_cart' | 'checkout_start';
  path?: string;
}) {
  if (!analyticsAllowed()) return;
  try {
    await apiPost('/analytics/events', payload);
  } catch {
    // Non-blocking
  }
}
