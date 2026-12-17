/**
 * Thin client for the customer's B2B quote list.
 *
 * Deliberately NOT re-exported through the commerce/api barrel: every
 * storefront route imports that barrel, and pulling this module in reshuffles
 * shared chunks enough to push tight-budget routes (e.g. /store) over their
 * RFC-004 budget. Only /account/quotes imports it, so only that route pays.
 */

import { apiGet } from '@/lib/api-client';
import { normalizeMyQuotes, type MyQuoteDTO } from './quote-view';

export async function listMyQuotes(): Promise<MyQuoteDTO[]> {
  const { data } = await apiGet<unknown>('/quotes');
  return normalizeMyQuotes(data);
}
