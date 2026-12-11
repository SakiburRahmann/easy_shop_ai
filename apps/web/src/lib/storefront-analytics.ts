import { apiPost } from './api-client';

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
 */
export async function trackStorefrontEvent(payload: {
  storeId: string;
  productId?: string;
  eventType: 'page_view' | 'product_view' | 'add_to_cart' | 'checkout_start';
  path?: string;
}) {
  try {
    await apiPost('/analytics/events', payload);
  } catch {
    // Non-blocking
  }
}
