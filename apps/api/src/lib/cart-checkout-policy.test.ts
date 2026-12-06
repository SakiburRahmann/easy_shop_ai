import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkInventoryLimit,
  computeMergedCartQuantity,
  findUnavailableCartItem,
  isValidUuid,
  resolveAvailableStock,
  serviceSlotKey,
} from './cart-checkout-policy.js';

test('isValidUuid validates v1-v5 UUIDs and rejects malformed strings', () => {
  assert.equal(isValidUuid('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidUuid(''), false);
  assert.equal(isValidUuid(null), false);
});

test('serviceSlotKey normalizes object key ordering and empty slots', () => {
  assert.equal(serviceSlotKey(null), '');
  assert.equal(serviceSlotKey(undefined), '');
  assert.equal(serviceSlotKey({}), '');
  assert.equal(
    serviceSlotKey({ date: '2026-12-20', startTime: '10:00', endTime: '11:00', available: true }),
    serviceSlotKey({ endTime: '11:00', startTime: '10:00', date: '2026-12-20' })
  );
  assert.notEqual(
    serviceSlotKey({ date: '2026-12-20', startTime: '10:00', endTime: '11:00' }),
    serviceSlotKey({ date: '2026-12-20', startTime: '11:00', endTime: '12:00' })
  );
});

test('checkInventoryLimit enforces tracked stock and allows untracked items', () => {
  assert.deepEqual(
    checkInventoryLimit({ trackInventory: true, availableStock: 3, requestedQty: 4 }),
    { ok: false, availableStock: 3 }
  );
  assert.deepEqual(
    checkInventoryLimit({ trackInventory: true, availableStock: 3, requestedQty: 3 }),
    { ok: true, availableStock: 3 }
  );
  assert.deepEqual(
    checkInventoryLimit({ trackInventory: false, availableStock: 0, requestedQty: 10 }),
    { ok: true, availableStock: 0 }
  );
});

test('computeMergedCartQuantity caps merged quantities by available stock without shrinking existing lines', () => {
  assert.equal(
    computeMergedCartQuantity({ existingQty: 2, incomingQty: 3, trackInventory: true, availableStock: 4 }),
    4
  );
  assert.equal(
    computeMergedCartQuantity({ existingQty: 3, incomingQty: 2, trackInventory: true, availableStock: 1 }),
    3
  );
  assert.equal(
    computeMergedCartQuantity({ existingQty: 0, incomingQty: 5, trackInventory: true, availableStock: 2 }),
    2
  );
  assert.equal(
    computeMergedCartQuantity({ existingQty: 0, incomingQty: 5, trackInventory: true, availableStock: 0 }),
    0
  );
  assert.equal(
    computeMergedCartQuantity({ existingQty: 2, incomingQty: 3, trackInventory: false, availableStock: 0 }),
    5
  );
});

test('resolveAvailableStock uses variant stock when variant is present', () => {
  assert.equal(resolveAvailableStock(20, 4, true), 4);
  assert.equal(resolveAvailableStock(20, 4, false), 20);
  assert.equal(resolveAvailableStock(-3, null, false), 0);
});

test('findUnavailableCartItem detects suspended products or stores', () => {
  assert.equal(
    findUnavailableCartItem([
      { products: { title: 'Headphones', status: 'active' }, stores: { status: 'active' } },
    ]),
    null
  );
  assert.deepEqual(
    findUnavailableCartItem([
      { products: { title: 'Old Item', status: 'suspended' }, stores: { status: 'active' } },
    ]),
    { title: 'Old Item', reason: 'inactive_product' }
  );
  assert.deepEqual(
    findUnavailableCartItem([
      { products: { title: 'Widget', status: 'active' }, stores: { status: 'suspended' } },
    ]),
    { title: 'Widget', reason: 'inactive_store' }
  );
});
