/**
 * Customer-side quote view model.
 *
 * The B2B quote loop previously dead-ended: a customer could request a quote
 * from the product page and later get a notification, but no surface ever
 * showed the seller's response. These helpers back /account/quotes — the
 * read side of quote_requests for the signed-in customer.
 *
 * Everything here is derived from the wire row: nothing is guessed. A quote
 * without a seller response says so; a status outside the known set renders
 * as unknown instead of masquerading as a real one.
 */

import { formatDateTime, formatMoney } from './format';

export type MyQuoteStatus = 'requested' | 'quoted' | 'accepted' | 'converted' | 'declined' | 'unknown';

export type MyQuoteFulfillment = 'physical' | 'digital' | 'service';

export interface MyQuoteDTO {
  id: string;
  storeName: string | null;
  storeCurrency: string | null;
  productId: string | null;
  productTitle: string | null;
  productSlug: string | null;
  productFulfillment: MyQuoteFulfillment;
  quantity: number;
  targetUnitPriceCents: number | null;
  quotedUnitPriceCents: number | null;
  status: MyQuoteStatus;
  notes: string;
  sellerResponse: string | null;
  createdAt: string;
}

type AnyRecord = Record<string, unknown>;

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readStatus(value: unknown): MyQuoteStatus {
  // Wire vocabulary is the DB's: fresh requests are 'pending' (the column
  // default), the buyer-facing word for that state is 'requested'. 'accepted'
  // is the buyer's own action (#440) and 'converted' the order that follows
  // it — anything else renders as unknown instead of masquerading.
  if (value === 'pending' || value === 'requested') return 'requested';
  return value === 'quoted' || value === 'accepted' || value === 'converted' || value === 'declined'
    ? value
    : 'unknown';
}

function readFulfillment(value: unknown): MyQuoteFulfillment {
  // Same convention checkout applies: a missing fulfillment_type means the
  // physical flow (address required), never an invented digital shortcut.
  return value === 'digital' || value === 'service' ? value : 'physical';
}

/** Normalizes the GET /quotes payload; malformed rows are dropped, not guessed. */
export function normalizeMyQuotes(data: unknown): MyQuoteDTO[] {
  const rows = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.items)
      ? data.items
      : [];
  return rows
    .map((row): MyQuoteDTO | null => {
      if (!isRecord(row)) return null;
      const id = asString(row.id);
      if (!id) return null;
      const product = isRecord(row.products) ? row.products : null;
      const store = isRecord(row.stores) ? row.stores : null;
      return {
        id,
        storeName: store ? asString(store.name) : null,
        storeCurrency: store ? asString(store.currency) : null,
        productId: asString(row.product_id ?? row.productId),
        productTitle: product ? asString(product.title) : null,
        productSlug: product ? asString(product.slug) : null,
        productFulfillment: readFulfillment(product?.fulfillment_type ?? product?.fulfillmentType),
        quantity: asNumber(row.quantity) ?? 1,
        targetUnitPriceCents: asNumber(row.target_price_cents ?? row.targetPriceCents),
        quotedUnitPriceCents: asNumber(row.quoted_unit_cents ?? row.quotedUnitCents),
        status: readStatus(row.status),
        notes: asString(row.notes) ?? '',
        sellerResponse: asString(row.seller_response ?? row.sellerResponse),
        createdAt: asString(row.created_at ?? row.createdAt) ?? '',
      };
    })
    .filter((quote): quote is MyQuoteDTO => quote !== null);
}

/**
 * Badge tone per status. `requested` is the seller's action pending (amber),
 * `quoted` is the customer's action pending (info), accepted/declined are
 * closed states.
 */
export function quoteStatusTone(status: MyQuoteStatus): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'requested':
      return 'warning';
    case 'quoted':
      return 'info';
    case 'accepted':
      return 'success';
    case 'converted':
      return 'success';
    case 'declined':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** Wire-accurate badge label; unknown statuses say unknown instead of faking. */
export function quoteStatusLabel(status: MyQuoteStatus): string {
  switch (status) {
    case 'requested':
      return 'Requested';
    case 'quoted':
      return 'Quoted';
    case 'accepted':
      return 'Accepted';
    case 'converted':
      return 'Converted to order';
    case 'declined':
      return 'Declined';
    default:
      return 'Unknown status';
  }
}

/**
 * One-line request summary: quantity first, target price when the buyer
 * named one. Returns "Quantity unavailable" only when the row itself is
 * malformed — the wire always sends a positive quantity.
 */
export function describeQuoteRequest(quote: MyQuoteDTO, currency?: string | null): string {
  if (!Number.isFinite(quote.quantity) || quote.quantity <= 0) {
    return 'Quantity unavailable';
  }
  const units = `${quote.quantity} unit${quote.quantity === 1 ? '' : 's'}`;
  if (quote.targetUnitPriceCents !== null && quote.targetUnitPriceCents > 0) {
    return `${units} · target ${formatMoney(quote.targetUnitPriceCents, currency)}/unit`;
  }
  return units;
}

/**
 * The seller's answer in one line, or null while there is none. `declined`
 * quotes carry the decline in the badge + seller response text, not in a
 * fabricated price line.
 */
export function describeQuoteResponse(quote: MyQuoteDTO, currency?: string | null): string | null {
  if (quote.status !== 'quoted' && quote.status !== 'accepted' && quote.status !== 'converted') return null;
  if (quote.quotedUnitPriceCents === null || quote.quotedUnitPriceCents <= 0) return null;
  const total = formatMoney(quote.quotedUnitPriceCents * quote.quantity, currency);
  return `${formatMoney(quote.quotedUnitPriceCents, currency)}/unit · ${total} for ${quote.quantity} unit${quote.quantity === 1 ? '' : 's'}`;
}

/**
 * Whether the buyer can act on this quote right now. Only a quote the
 * seller has priced (`quoted` with a positive quoted unit price) carries
 * terms to accept — an accept button on a prose-only response, a not-yet-
 * answered request, or a closed status would be a fake action. The same
 * rule is enforced server-side by POST /quotes/:id/accept.
 */
export function canAcceptQuote(quote: MyQuoteDTO): boolean {
  return (
    quote.status === 'quoted' &&
    quote.quotedUnitPriceCents !== null &&
    quote.quotedUnitPriceCents > 0
  );
}

/**
 * Whether the buyer can turn this quote into an order right now. Mirrors the
 * server rule on POST /quotes/:id/order: only an accepted quote with a
 * positive quoted unit price AND a real product behind it becomes an order —
 * a quote whose product was deleted has no line item to order, and no UI
 * button should promise otherwise.
 */
export function canConvertQuote(quote: MyQuoteDTO): boolean {
  return (
    quote.status === 'accepted' &&
    quote.productId !== null &&
    quote.quotedUnitPriceCents !== null &&
    quote.quotedUnitPriceCents > 0
  );
}

/** Relative-free, timezone-stable submitted timestamp for the card meta line. */
export function quoteSubmittedAt(quote: MyQuoteDTO): string | null {
  return quote.createdAt ? formatDateTime(quote.createdAt) : null;
}
