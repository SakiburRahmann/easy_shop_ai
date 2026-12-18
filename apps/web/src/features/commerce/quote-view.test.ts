import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAcceptQuote,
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
  assert.equal(q.quantity, 3);
  assert.equal(q.targetUnitPriceCents, 1200);
  assert.equal(q.quotedUnitPriceCents, null);
  assert.equal(q.status, 'requested');
  assert.equal(q.sellerResponse, null);
  assert.equal(q.notes, 'Can you do better than the tier price?');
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

test('quoteStatusTone maps the four wire states and fails closed neutral', () => {
  assert.equal(quoteStatusTone('requested'), 'warning');
  assert.equal(quoteStatusTone('quoted'), 'info');
  assert.equal(quoteStatusTone('accepted'), 'success');
  assert.equal(quoteStatusTone('declined'), 'danger');
  assert.equal(quoteStatusTone('unknown'), 'neutral');
});

test('quoteStatusLabel uses wire-accurate words', () => {
  assert.equal(quoteStatusLabel('requested'), 'Requested');
  assert.equal(quoteStatusLabel('quoted'), 'Quoted');
  assert.equal(quoteStatusLabel('accepted'), 'Accepted');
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
