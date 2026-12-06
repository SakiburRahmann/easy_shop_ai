import test from 'node:test';
import assert from 'node:assert/strict';
import { appendPersistenceNotices, resolveAiProductDefaults } from './seller-ai-helpers.js';

test('resolveAiProductDefaults disables stock tracking for digital and service products', () => {
  assert.deepEqual(
    resolveAiProductDefaults({ fulfillmentType: 'digital', priceCents: 2900, stockQty: 25 }),
    { fulfillmentType: 'digital', trackInventory: false, stockQty: 0, priceCents: 2900 }
  );
  assert.deepEqual(
    resolveAiProductDefaults({ fulfillmentType: 'service', priceCents: 9500 }),
    { fulfillmentType: 'service', trackInventory: false, stockQty: 0, priceCents: 9500 }
  );
  assert.deepEqual(
    resolveAiProductDefaults({ fulfillmentType: 'physical', priceCents: 4500, stockQty: 12 }),
    { fulfillmentType: 'physical', trackInventory: true, stockQty: 12, priceCents: 4500 }
  );
  assert.deepEqual(
    resolveAiProductDefaults({ priceCents: 'bad', stockQty: -4 }),
    { fulfillmentType: 'physical', trackInventory: true, stockQty: 0, priceCents: 1999 }
  );
});

test('appendPersistenceNotices appends failure details cleanly when present', () => {
  assert.equal(appendPersistenceNotices('Updated store.', []), 'Updated store.');
  assert.equal(
    appendPersistenceNotices('Updated store.', ['Promo code SAVE10 could not be saved.']),
    'Updated store.\n\nNote: Promo code SAVE10 could not be saved.'
  );
});
