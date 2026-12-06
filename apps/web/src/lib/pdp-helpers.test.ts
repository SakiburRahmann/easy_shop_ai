import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isProductPurchasable,
  mapApiQnaToPdp,
  parseTargetPriceCents,
  resolveActiveStockQty,
} from './pdp-helpers';

test('mapApiQnaToPdp preserves answeredBy=ai as answeredByAi=true', () => {
  const mapped = mapApiQnaToPdp([
    { id: '1', question: 'Fits true?', answer: 'Yes', answeredBy: 'ai', createdAt: '2026-12-05T00:00:00Z' },
    { id: '2', question: 'Washable?', answer: 'Hand wash', answeredBy: 'seller', createdAt: '2026-12-05T00:00:00Z' },
  ]);
  assert.equal(mapped[0]?.answeredByAi, true);
  assert.equal(mapped[1]?.answeredByAi, false);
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
