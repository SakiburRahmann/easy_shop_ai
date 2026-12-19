import assert from 'node:assert/strict';
import test from 'node:test';
import { isKnownOrderStatus } from '@easyshop/shared';
import { ORDER_STATUS_FILTERS, orderStatusMeta } from './order-status';

// The lifecycle machine itself (cancellable/terminal sets, return eligibility,
// timeline positions, the digital no-parcel rule) is pinned in the canonical
// home since ARCH-04: packages/shared/src/order-lifecycle.test.ts. What is
// tested here is the web-presentational layer: the meta view-model and the
// filter chips.

test('every order status has copy and a tone', () => {
  for (const status of ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded'] as const) {
    assert.ok(isKnownOrderStatus(status));
    const meta = orderStatusMeta(status);
    assert.ok(meta.label.length > 0);
    assert.ok(meta.description.length > 0);
    assert.ok(['neutral', 'info', 'success', 'warning', 'danger'].includes(meta.tone));
  }
  assert.equal(isKnownOrderStatus('unknown'), false);
  assert.equal(orderStatusMeta('unknown').label, 'Pending');
});

test('the meta view-model carries the canonical step positions', () => {
  assert.equal(orderStatusMeta('shipped').step, 3);
  assert.equal(orderStatusMeta('delivered').step, 4);
  assert.equal(orderStatusMeta('cancelled').step, null);
  assert.equal(orderStatusMeta('refund_requested').step, null);
});

test('order filter chips stay defined', () => {
  assert.ok(ORDER_STATUS_FILTERS.length >= 5);
  assert.equal(ORDER_STATUS_FILTERS[0]?.key, 'all');
  const returns = ORDER_STATUS_FILTERS.find((f) => f.key === 'returns');
  assert.deepEqual(returns?.statuses, ['refund_requested', 'refunded']);
});
