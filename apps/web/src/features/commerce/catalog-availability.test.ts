import test from 'node:test';
import assert from 'node:assert/strict';
import { availabilityLabel, isProductUnavailable } from './catalog-availability';

test('isProductUnavailable respects trackInventory flag for digital/service/untracked items', () => {
  assert.equal(
    isProductUnavailable({ fulfillmentType: 'digital', stockQty: 0, trackInventory: false }),
    false
  );
  assert.equal(
    isProductUnavailable({ fulfillmentType: 'service', stockQty: 0, trackInventory: false }),
    false
  );
  assert.equal(
    isProductUnavailable({ fulfillmentType: 'physical', stockQty: 0, trackInventory: false }),
    false
  );
  assert.equal(
    isProductUnavailable({ fulfillmentType: 'physical', stockQty: 0, trackInventory: true }),
    true
  );
  assert.equal(
    isProductUnavailable({ fulfillmentType: 'physical', stockQty: 4, trackInventory: true }),
    false
  );
});

test('availabilityLabel describes digital, service, tracked, and out-of-stock states accurately', () => {
  assert.equal(
    availabilityLabel({ fulfillmentType: 'digital', stockQty: 0, trackInventory: false }),
    'Instant digital download'
  );
  assert.equal(
    availabilityLabel({ fulfillmentType: 'service', stockQty: 0, trackInventory: false }),
    'Bookable service'
  );
  assert.equal(
    availabilityLabel({ fulfillmentType: 'physical', stockQty: 8, trackInventory: true }),
    '8 available'
  );
  assert.equal(
    availabilityLabel({ fulfillmentType: 'physical', stockQty: 0, trackInventory: true }),
    'Out of stock'
  );
});
