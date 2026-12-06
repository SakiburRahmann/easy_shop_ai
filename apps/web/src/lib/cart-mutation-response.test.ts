import test from 'node:test';
import assert from 'node:assert/strict';
import { asCartDTO, displayItemCount } from './cart-mutation-response';

const validCart = {
  id: 'cart-1',
  items: [{ id: 'item-1', quantity: 2 }],
  stores: [],
  totals: {
    itemCount: 2,
    subtotalCents: 9600,
    discountCents: 0,
    shippingCents: 0,
    taxCents: 0,
    totalCents: 9600,
  },
};

test('asCartDTO accepts a complete cart-mutation response payload', () => {
  assert.equal(asCartDTO(validCart), validCart as never);
});

test('asCartDTO rejects undefined, null and non-object payloads', () => {
  assert.equal(asCartDTO(undefined), null);
  assert.equal(asCartDTO(null), null);
  assert.equal(asCartDTO('cart'), null);
  assert.equal(asCartDTO(42), null);
});

test('asCartDTO rejects payloads without an items array (cannot blank out cart state)', () => {
  assert.equal(asCartDTO({ ...validCart, items: undefined }), null);
  assert.equal(asCartDTO({ ...validCart, items: 'two' }), null);
});

test('asCartDTO rejects payloads without numeric totals.itemCount', () => {
  assert.equal(asCartDTO({ ...validCart, totals: undefined }), null);
  assert.equal(asCartDTO({ ...validCart, totals: { ...validCart.totals, itemCount: '2' } }), null);
});

test('displayItemCount adds optimistic bumps to the authoritative count', () => {
  assert.equal(displayItemCount(1, 2), 3);
  assert.equal(displayItemCount(0, 1), 1);
});

test('displayItemCount never renders a negative badge', () => {
  assert.equal(displayItemCount(0, -1), 0);
  assert.equal(displayItemCount(2, -5), 0);
});

test('displayItemCount ignores fractional noise from bad payloads', () => {
  assert.equal(displayItemCount(1.7, 0), 1);
  assert.equal(displayItemCount(1, 2.9), 3);
});

test('displayItemCount returns the plain count when nothing is pending', () => {
  assert.equal(displayItemCount(7, 0), 7);
});
