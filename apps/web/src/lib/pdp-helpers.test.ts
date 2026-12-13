import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdpShippingEstimateLines,
  isProductPurchasable,
  mapApiQnaToPdp,
  parseTargetPriceCents,
  resolveActiveStockQty,
} from './pdp-helpers';

test('mapApiQnaToPdp flags answeredBy=store_ai as answeredByAi (DB CHECK value)', () => {
  const mapped = mapApiQnaToPdp([
    { id: '1', question: 'Fits true?', answer: 'Yes', answeredBy: 'store_ai', createdAt: '2026-12-05T00:00:00Z', answeredAt: '2026-12-05T00:01:00Z' },
    { id: '2', question: 'Washable?', answer: 'Hand wash', answeredBy: 'seller', createdAt: '2026-12-05T00:00:00Z', answeredAt: '2026-12-05T00:02:00Z' },
    { id: '3', question: 'Shipping?', answer: null, answeredBy: null, createdAt: '2026-12-05T00:00:00Z', answeredAt: null },
  ]);
  assert.equal(mapped[0]?.answeredByAi, true);
  assert.equal(mapped[1]?.answeredByAi, false);
  assert.equal(mapped[2]?.answeredByAi, false);
  assert.equal(mapped[2]?.answer, null);
});

test('resolveActiveStockQty uses selected variant stock when inventory is tracked', () => {
  assert.equal(resolveActiveStockQty({ stockQty: 15, trackInventory: true }, { stockQty: 0 }), 0);
  assert.equal(resolveActiveStockQty({ stockQty: 0, trackInventory: true }, { stockQty: 4 }), 4);
  assert.equal(resolveActiveStockQty({ stockQty: 12, trackInventory: true }, null), 12);
  assert.equal(resolveActiveStockQty({ stockQty: 0, trackInventory: false }, { stockQty: 0 }), 99);
});

test('isProductPurchasable blocks out-of-stock variants and missing service slots', () => {
  assert.deepEqual(
    isProductPurchasable(
      { fulfillmentType: 'physical', stockQty: 10, trackInventory: true },
      { stockQty: 0 },
      null,
    ),
    { purchasable: false, reason: 'Out of stock' },
  );
  assert.deepEqual(
    isProductPurchasable(
      { fulfillmentType: 'service', stockQty: 10, trackInventory: false },
      null,
      null,
    ),
    { purchasable: false, reason: 'Choose an available time slot' },
  );
  assert.deepEqual(
    isProductPurchasable(
      { fulfillmentType: 'service', stockQty: 10, trackInventory: false },
      null,
      { startTime: '10:00', endTime: '11:00' },
    ),
    { purchasable: true, reason: null },
  );
});

test('parseTargetPriceCents converts positive dollar strings to integer cents', () => {
  assert.equal(parseTargetPriceCents(''), undefined);
  assert.equal(parseTargetPriceCents('-5'), undefined);
  assert.equal(parseTargetPriceCents('19.99'), 1999);
});

test('buildPdpShippingEstimateLines builds the honest Amazon-style line set', () => {
  const fmt = (cents: number) => '$' + (cents / 100).toFixed(2);
  const lines = buildPdpShippingEstimateLines(
    { estimatedDays: '3-5 business days', freeShippingThresholdCents: 7500, flatRateCents: 499 },
    fmt,
  );
  assert.equal(lines.shipsIn, 'Ships in 3-5 business days');
  assert.equal(lines.freeShippingOver, 'Free shipping over $75.00');
  assert.equal(lines.shippingFrom, undefined); // threshold implies the cheaper outcome
});

test('buildPdpShippingEstimateLines shows flat rate when no threshold exists', () => {
  const fmt = (cents: number) => '$' + (cents / 100).toFixed(2);
  const lines = buildPdpShippingEstimateLines(
    { estimatedDays: '2 business days', freeShippingThresholdCents: null, flatRateCents: 499 },
    fmt,
  );
  assert.equal(lines.shipsIn, 'Ships in 2 business days');
  assert.equal(lines.freeShippingOver, undefined);
  assert.equal(lines.shippingFrom, 'Shipping from $4.99');
});

test('buildPdpShippingEstimateLines degrades garbage profile fields safely', () => {
  const fmt = (cents: number) => '$' + (cents / 100).toFixed(2);
  const lines = buildPdpShippingEstimateLines(
    { estimatedDays: '', freeShippingThresholdCents: -1, flatRateCents: -499 },
    fmt,
  );
  assert.equal(lines.shipsIn, 'Ships soon'); // blank lead time falls back
  assert.equal(lines.freeShippingOver, 'Free shipping'); // negative threshold collapses to free
  assert.equal(lines.shippingFrom, undefined); // negative flat rate is dropped
});

test('buildPdpShippingEstimateLines caps oversized lead-time text', () => {
  const lines = buildPdpShippingEstimateLines(
    { estimatedDays: 'x'.repeat(500), freeShippingThresholdCents: null, flatRateCents: null },
    (cents) => '$' + cents,
  );
  assert.ok(lines.shipsIn.length <= 'Ships in '.length + 60);
  assert.equal(lines.shipsIn, 'Ships in ' + 'x'.repeat(60));
});
