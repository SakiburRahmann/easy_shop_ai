import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkInventoryLimit,
  computeMergedCartQuantity,
  findUnavailableCartItem,
  isValidUuid,
  resolveAvailableStock,
  serviceSlotKey,
  validateCartLinesBeforeCheckout,
  validateShippingAddressFields,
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

test('validateShippingAddressFields rejects whitespace-only fields and accepts complete addresses', () => {
  assert.ok(validateShippingAddressFields(null));
  assert.ok(
    validateShippingAddressFields({
      recipientName: '   ',
      phone: '123456',
      line1: '123 Main',
      city: 'NY',
      postalCode: '10001',
      country: 'US',
    })
  );
  assert.equal(
    validateShippingAddressFields({
      recipientName: 'Jane Doe',
      phone: '+15551234',
      line1: '123 Main St',
      city: 'New York',
      postalCode: '10001',
      country: 'US',
    }),
    null
  );
});

test('validateCartLinesBeforeCheckout catches aggregated duplicate stock, inactive variants, and missing service slots', () => {
  // Two cart rows referencing same physical product whose sum exceeds stock_qty
  const dupStockRes = validateCartLinesBeforeCheckout([
    {
      product_id: 'p1',
      quantity: 2,
      products: { id: 'p1', title: 'Wool Jacket', status: 'active', fulfillment_type: 'physical', track_inventory: true, stock_qty: 3 },
      stores: { status: 'active' },
    },
    {
      product_id: 'p1',
      quantity: 2,
      products: { id: 'p1', title: 'Wool Jacket', status: 'active', fulfillment_type: 'physical', track_inventory: true, stock_qty: 3 },
      stores: { status: 'active' },
    },
  ]);
  assert.equal(dupStockRes.ok, false);
  if (!dupStockRes.ok) assert.equal(dupStockRes.code, 'INSUFFICIENT_STOCK');

  // Service item missing service_slot
  const missingSlotRes = validateCartLinesBeforeCheckout([
    {
      product_id: 'p2',
      quantity: 1,
      service_slot: null,
      products: { id: 'p2', title: 'Styling Consultation', status: 'active', fulfillment_type: 'service', track_inventory: false },
      stores: { status: 'active' },
    },
  ]);
  assert.equal(missingSlotRes.ok, false);
  if (!missingSlotRes.ok) assert.equal(missingSlotRes.code, 'SERVICE_SLOT_REQUIRED');

  // Inactive variant
  const inactiveVarRes = validateCartLinesBeforeCheckout([
    {
      product_id: 'p3',
      variant_id: 'v1',
      quantity: 1,
      products: { id: 'p3', title: 'Tee', status: 'active', fulfillment_type: 'physical', track_inventory: true, stock_qty: 10 },
      product_variants: { id: 'v1', is_active: false, stock_qty: 5 },
      stores: { status: 'active' },
    },
  ]);
  assert.equal(inactiveVarRes.ok, false);
  if (!inactiveVarRes.ok) assert.equal(inactiveVarRes.code, 'PRODUCT_UNAVAILABLE');
});
