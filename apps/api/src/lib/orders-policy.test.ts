import test from 'node:test';
import assert from 'node:assert/strict';
import { clampRefundCents, isValidOrderStatusFilter } from './orders-policy.js';

// Lifecycle-rule coverage (cancellable set, return eligibility, rejection
// fallbacks, timeline) lives in the canonical home since ARCH-04:
// packages/shared/src/order-lifecycle.test.ts.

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
  assert.equal(isValidOrderStatusFilter(undefined), false);
  assert.equal(isValidOrderStatusFilter(42), false);
});
