import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAcceptQuote,
  canConvertQuote,
  describeQuoteRequest,
  describeQuoteResponse,
  normalizeMyQuotes,
  quoteStatusLabel,
  quoteStatusTone,
  quoteSubmittedAt,
} from './quote-view';

function rowFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'q-1',
    quantity: 3,
    target_price_cents: 1200,
    quoted_unit_cents: null,
    status: 'requested',
    notes: 'Can you do better than the tier price?',
    seller_response: null,
    created_at: '2026-12-17T09:30:00.000Z',
    products: { title: 'ANC Studio Headphones', slug: 'anc-studio-headphones' },
    stores: { name: 'Northwind Goods', slug: 'northwind-goods' },
    ...overrides,
  };
}

test('normalizeMyQuotes maps wire rows into the customer view model', () => {
  const quotes = normalizeMyQuotes([rowFixture()]);
  assert.equal(quotes.length, 1);
  const q = quotes[0]!;
  assert.equal(q.id, 'q-1');
  assert.equal(q.storeName, 'Northwind Goods');
  assert.equal(q.productTitle, 'ANC Studio Headphones');
  assert.equal(q.productSlug, 'anc-studio-headphones');
  assert.equal(q.productId, null);
  assert.equal(q.productFulfillment, 'physical');
  assert.equal(q.quantity, 3);
  assert.equal(q.targetUnitPriceCents, 1200);
  assert.equal(q.quotedUnitPriceCents, null);
  assert.equal(q.status, 'requested');
  assert.equal(q.sellerResponse, null);
  assert.equal(q.notes, 'Can you do better than the tier price?');
});

test('normalizeMyQuotes reads the real wire vocabulary: pending renders as Requested', () => {
  // quote_requests.status defaults to 'pending' in the DB — the buyer-facing
  // word for that state is Requested. Before this mapping every fresh quote
  // rendered as "Unknown status".
  const fresh = normalizeMyQuotes([{ ...rowFixture(), status: 'pending' }])[0]!;
  assert.equal(fresh.status, 'requested');
  assert.equal(quoteStatusLabel(fresh.status), 'Requested');
});

test('normalizeMyQuotes reads product identity and fulfillment type', () => {
  const withProduct = normalizeMyQuotes([
    rowFixture({ product_id: 'p-1', products: { title: 'Bulk Kit', slug: 'bulk-kit', fulfillment_type: 'digital' } }),
  ])[0]!;
  assert.equal(withProduct.productId, 'p-1');
  assert.equal(withProduct.productFulfillment, 'digital');
  // A missing fulfillment_type means physical — checkout's own convention.
  const noType = normalizeMyQuotes([rowFixture({ product_id: 'p-2' })])[0]!;
  assert.equal(noType.productFulfillment, 'physical');
  // camelCase wire shape.
  const camel = normalizeMyQuotes([
    rowFixture({ product_id: undefined, productId: 'p-3', products: { title: 'Kit', slug: 'kit', fulfillmentType: 'service' } }),
  ])[0]!;
  assert.equal(camel.productId, 'p-3');
  assert.equal(camel.productFulfillment, 'service');
});

test('normalizeMyQuotes accepts snake_case and camelCase wire shapes', () => {
  const camel = normalizeMyQuotes([
    rowFixture({ quoted_unit_cents: undefined, quotedUnitCents: 900, seller_response: undefined, sellerResponse: 'Reply', created_at: undefined, createdAt: '2026-12-17T09:30:00.000Z' }),
  ]);
  assert.equal(camel[0]?.quotedUnitPriceCents, 900);
  assert.equal(camel[0]?.sellerResponse, 'Reply');
});

test('normalizeMyQuotes accepts { items: [...] } envelopes and drops junk rows', () => {
  const quotes = normalizeMyQuotes({ items: [rowFixture(), 'junk', null, { nope: true }, { id: '', quantity: 2 }] });
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0]?.id, 'q-1');
  // Non-array junk is not a quote list.
  assert.deepEqual(normalizeMyQuotes(null), []);
  assert.deepEqual(normalizeMyQuotes('nope'), []);
  assert.deepEqual(normalizeMyQuotes({ items: 'nope' }), []);
});

test('normalizeMyQuotes fails closed on unknown statuses and missing joins', () => {
  const quotes = normalizeMyQuotes([rowFixture({ status: 'shipped', products: null, stores: null, quantity: null })]);
  assert.equal(quotes[0]?.status, 'unknown');
  assert.equal(quotes[0]?.storeName, null);
  assert.equal(quotes[0]?.productTitle, null);
  // Malformed quantity falls back to 1 rather than rendering 0 units.
  assert.equal(quotes[0]?.quantity, 1);
});

test('quoteStatusTone maps the wire states and fails closed neutral', () => {
  assert.equal(quoteStatusTone('requested'), 'warning');
  assert.equal(quoteStatusTone('quoted'), 'info');
  assert.equal(quoteStatusTone('accepted'), 'success');
  assert.equal(quoteStatusTone('converted'), 'success');
  assert.equal(quoteStatusTone('declined'), 'danger');
  assert.equal(quoteStatusTone('unknown'), 'neutral');
});

test('quoteStatusLabel uses wire-accurate words', () => {
  assert.equal(quoteStatusLabel('requested'), 'Requested');
  assert.equal(quoteStatusLabel('quoted'), 'Quoted');
  assert.equal(quoteStatusLabel('accepted'), 'Accepted');
  assert.equal(quoteStatusLabel('converted'), 'Converted to order');
  assert.equal(quoteStatusLabel('declined'), 'Declined');
  assert.equal(quoteStatusLabel('unknown'), 'Unknown status');
});

test('describeQuoteRequest states quantity and the optional target price', () => {
  const q = normalizeMyQuotes([rowFixture()])[0]!;
  assert.equal(describeQuoteRequest(q, 'USD'), '3 units · target $12.00/unit');
  const noTarget = normalizeMyQuotes([rowFixture({ target_price_cents: null })])[0]!;
  assert.equal(describeQuoteRequest(noTarget, 'USD'), '3 units');
  const single = normalizeMyQuotes([rowFixture({ quantity: 1 })])[0]!;
  assert.equal(describeQuoteRequest(single, 'USD'), '1 unit · target $12.00/unit');
});

test('describeQuoteResponse prices the seller answer only when one exists', () => {
  const quoted = normalizeMyQuotes([rowFixture({ status: 'quoted', quoted_unit_cents: 900 })])[0]!;
  assert.equal(describeQuoteResponse(quoted, 'USD'), '$9.00/unit · $27.00 for 3 units');
  const accepted = normalizeMyQuotes([rowFixture({ status: 'accepted', quoted_unit_cents: 900 })])[0]!;
  assert.equal(describeQuoteResponse(accepted, 'USD'), '$9.00/unit · $27.00 for 3 units');
  // Declined and requested never invent a price line.
  assert.equal(describeQuoteResponse(normalizeMyQuotes([rowFixture({ status: 'declined', quoted_unit_cents: 900 })])[0]!, 'USD'), null);
  assert.equal(describeQuoteResponse(normalizeMyQuotes([rowFixture()])[0]!, 'USD'), null);
  // A quoted status without a usable price says nothing rather than $0.00.
  assert.equal(describeQuoteResponse(normalizeMyQuotes([rowFixture({ status: 'quoted' })])[0]!, 'USD'), null);
  // The converted quote keeps showing the price it was honored at.
  const converted = normalizeMyQuotes([rowFixture({ status: 'converted', quoted_unit_cents: 900 })])[0]!;
  assert.equal(describeQuoteResponse(converted, 'USD'), '$9.00/unit · $27.00 for 3 units');
  // Single-unit wording.
  const single = normalizeMyQuotes([rowFixture({ status: 'quoted', quoted_unit_cents: 900, quantity: 1 })])[0]!;
  assert.equal(describeQuoteResponse(single, 'USD'), '$9.00/unit · $9.00 for 1 unit');
});

test('quoteSubmittedAt renders the stable UTC display form and tolerates blanks', () => {
  const q = normalizeMyQuotes([rowFixture()])[0]!;
  assert.equal(quoteSubmittedAt(q), 'Dec 17, 2026, 9:30 AM');
  const blank = normalizeMyQuotes([rowFixture({ created_at: '' })])[0]!;
  assert.equal(quoteSubmittedAt(blank), null);
});

test('canAcceptQuote allows exactly the priced quoted state', () => {
  // The only state with terms to accept: seller priced it, buyer has not acted.
  const open = normalizeMyQuotes([rowFixture({ status: 'quoted', quoted_unit_cents: 900 })])[0]!;
  assert.equal(canAcceptQuote(open), true);
  // A prose-only response has no terms to accept.
  const proseOnly = normalizeMyQuotes([rowFixture({ status: 'quoted' })])[0]!;
  assert.equal(canAcceptQuote(proseOnly), false);
  // Zero/negative prices are never acceptable terms.
  const zero = normalizeMyQuotes([rowFixture({ status: 'quoted', quoted_unit_cents: 0 })])[0]!;
  assert.equal(canAcceptQuote(zero), false);
  // Closed and pending states are not actionable.
  assert.equal(canAcceptQuote(normalizeMyQuotes([rowFixture({ status: 'accepted', quoted_unit_cents: 900 })])[0]!), false);
  assert.equal(canAcceptQuote(normalizeMyQuotes([rowFixture({ status: 'declined', quoted_unit_cents: 900 })])[0]!), false);
  assert.equal(canAcceptQuote(normalizeMyQuotes([rowFixture()])[0]!), false);
  // Unknown status never renders an accept action.
  const unknown = normalizeMyQuotes([{ ...rowFixture(), status: 'weird' }])[0]!;
  assert.equal(unknown.status, 'unknown');
  assert.equal(canAcceptQuote(unknown), false);
});

test('canConvertQuote mirrors the server rule for POST /quotes/:id/order', () => {
  // Exactly the convertible state: accepted + real product + positive price.
  const ready = normalizeMyQuotes([
    rowFixture({ status: 'accepted', quoted_unit_cents: 900, product_id: 'p-1' }),
  ])[0]!;
  assert.equal(canConvertQuote(ready), true);
  // Not yet accepted — nothing to convert.
  assert.equal(
    canConvertQuote(normalizeMyQuotes([rowFixture({ status: 'quoted', quoted_unit_cents: 900, product_id: 'p-1' })])[0]!),
    false
  );
  // Product deleted after the quote — no line item exists to order.
  assert.equal(
    canConvertQuote(normalizeMyQuotes([rowFixture({ status: 'accepted', quoted_unit_cents: 900 })])[0]!),
    false
  );
  // A prose-only acceptance with no price cannot become an order.
  assert.equal(
    canConvertQuote(normalizeMyQuotes([rowFixture({ status: 'accepted', product_id: 'p-1' })])[0]!),
    false
  );
  // Already converted / declined / unknown are closed states.
  assert.equal(
    canConvertQuote(normalizeMyQuotes([rowFixture({ status: 'converted', quoted_unit_cents: 900, product_id: 'p-1' })])[0]!),
    false
  );
  assert.equal(
    canConvertQuote(normalizeMyQuotes([rowFixture({ status: 'declined', quoted_unit_cents: 900, product_id: 'p-1' })])[0]!),
    false
  );
});
