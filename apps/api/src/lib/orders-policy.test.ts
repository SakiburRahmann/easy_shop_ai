import test from 'node:test';
import assert from 'node:assert/strict';
import { isCancellableStatus, statusAfterReturnRejection } from './orders-policy.js';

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
