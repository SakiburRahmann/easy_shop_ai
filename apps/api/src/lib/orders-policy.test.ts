import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRefundCents,
  isCancellableStatus,
  isReturnableOrder,
  isValidOrderStatusFilter,
  statusAfterReturnRejection,
} from './orders-policy.js';

test('an order can be cancelled until the store ships it', () => {
  for (const status of ['pending', 'confirmed', 'processing']) {
    assert.equal(isCancellableStatus(status), true, status);
  }
  for (const status of ['shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded']) {
    assert.equal(isCancellableStatus(status), false, status);
  }
  assert.equal(isCancellableStatus(undefined), false);
});

test('a rejected return puts the order back to the status it had before', () => {
  assert.equal(statusAfterReturnRejection('delivered'), 'delivered');
  assert.equal(statusAfterReturnRejection('shipped'), 'shipped');
  assert.equal(statusAfterReturnRejection('confirmed'), 'confirmed');
});

test('closed or unknown previous statuses fall back to delivered', () => {
  for (const value of ['refund_requested', 'refunded', 'cancelled', '', null, undefined, 42]) {
    assert.equal(statusAfterReturnRejection(value), 'delivered', String(value));
  }
});

test('isReturnableOrder aligns physical vs digital/service return rules and blocks open/closed returns', () => {
  assert.deepEqual(
    isReturnableOrder('confirmed', { hasPhysicalItems: true, paymentStatus: 'paid' }),
    {
      ok: false,
      code: 'USE_CANCEL_INSTEAD',
      message: 'Cancel unshipped physical orders directly instead of requesting a return',
    }
  );
  assert.deepEqual(
    isReturnableOrder('delivered', { hasPhysicalItems: true, paymentStatus: 'paid' }),
    { ok: true }
  );
  assert.deepEqual(
    isReturnableOrder('confirmed', { hasPhysicalItems: false, paymentStatus: 'paid' }),
    { ok: true }
  );
  assert.deepEqual(
    isReturnableOrder('refund_requested', { hasPhysicalItems: true, paymentStatus: 'paid' }),
    {
      ok: false,
      code: 'RETURN_ALREADY_REQUESTED',
      message: 'A return request for this order is already open',
    }
  );
  assert.deepEqual(
    isReturnableOrder('delivered', { hasPhysicalItems: true, paymentStatus: 'refunded' }),
    {
      ok: false,
      code: 'RETURN_NOT_ALLOWED',
      message: 'A cancelled or refunded order cannot be returned',
    }
  );
});

test('clampRefundCents clamps requested refund cleanly and rejects non-positive totals', () => {
  assert.equal(clampRefundCents(5000, undefined), 5000);
  assert.equal(clampRefundCents(5000, 9999), 5000);
  assert.equal(clampRefundCents(5000, 1200), 1200);
  assert.equal(clampRefundCents(0, 100), null);
  assert.equal(clampRefundCents(5000, 0), null);
});

test('isValidOrderStatusFilter accepts valid lifecycle values and rejects arbitrary input', () => {
  assert.equal(isValidOrderStatusFilter('delivered'), true);
  assert.equal(isValidOrderStatusFilter('refund_requested'), true);
  assert.equal(isValidOrderStatusFilter('bogus_status'), false);
});
