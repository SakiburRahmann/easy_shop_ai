/**
 * Thin client for the customer's B2B quote list.
 *
 * Deliberately NOT re-exported through the commerce/api barrel: every
 * storefront route imports that barrel, and pulling this module in reshuffles
 * shared chunks enough to push tight-budget routes (e.g. /store) over their
 * RFC-004 budget. Only /account/quotes imports it, so only that route pays.
 */

import { apiGet, apiPost } from '@/lib/api-client';
import { normalizeMyQuotes, type MyQuoteDTO } from './quote-view';

export async function listMyQuotes(): Promise<MyQuoteDTO[]> {
  const { data } = await apiGet<unknown>('/quotes');
  return normalizeMyQuotes(data);
}

/**
 * Accepts a seller's quote (POST /quotes/:id/accept). The server guards the
 * transition atomically (quoted + priced only, caller-owned); a stale state
 * surfaces as an honest 409 instead of a silent overwrite. Returns the
 * normalized updated quote, or null when the wire shape is unusable.
 */
export async function acceptMyQuote(quoteId: string): Promise<MyQuoteDTO | null> {
  const { data } = await apiPost<{ quote?: unknown }>(`/quotes/${quoteId}/accept`, {});
  const row = data?.quote;
  return row ? normalizeMyQuotes([row])[0] ?? null : null;
}

export interface ConvertQuoteOrderPayload {
  idempotencyKey: string;
  paymentMethod: 'cod' | 'simulated_card';
  shippingAddress?: Record<string, string>;
}

/**
 * A per-attempt idempotency key, minted once when the buyer opens the order
 * panel and reused across retries of that attempt — exactly the checkout
 * discipline, so a network retry can never create a second order for the
 * same quote conversion.
 */
export function newQuoteOrderIdempotencyKey(): string {
  return `quote-order-${crypto.randomUUID()}`;
}

/**
 * Converts an accepted quote into an order (POST /quotes/:id/order). The
 * server flips the quote to `converted` atomically before creating the order
 * at the quoted price through the checkout RPC; failures restore the quote
 * to `accepted` so the buyer can retry. Server error messages surface
 * through the thrown error, keyed inline by the caller.
 */
export async function convertQuoteToOrder(
  quoteId: string,
  payload: ConvertQuoteOrderPayload
): Promise<void> {
  await apiPost(`/quotes/${quoteId}/order`, payload);
}
