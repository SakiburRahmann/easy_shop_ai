import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ORDER_STATUS_FILTERS,
  canCancelOrder,
  canRequestReturn,
  isKnownOrderStatus,
  isTerminalOrderStatus,
  orderStatusMeta,
  orderListProgress,
  orderTimeline,
} from './order-status';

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

test('orders can be cancelled until the store ships them', () => {
  assert.equal(canCancelOrder('pending'), true);
  assert.equal(canCancelOrder('confirmed'), true);
  assert.equal(canCancelOrder('processing'), true);
  for (const status of ['shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded'] as const) {
    assert.equal(canCancelOrder(status), false, status);
  }
});

test('physical orders can be returned once shipped or delivered', () => {
  const paid = { hasPhysicalItems: true, paymentStatus: 'paid' as const };
  assert.equal(canRequestReturn('delivered', paid), true);
  assert.equal(canRequestReturn('shipped', paid), true);
  assert.equal(canRequestReturn('confirmed', paid), false);
  assert.equal(canRequestReturn('pending', paid), false);
  assert.equal(canRequestReturn('refund_requested', paid), false);
  assert.equal(canRequestReturn('cancelled', paid), false);
  assert.equal(canRequestReturn('refunded', paid), false);
  assert.equal(canRequestReturn('delivered', { hasPhysicalItems: true, paymentStatus: 'refunded' }), false);
});

test('orders that never ship can be refunded after confirmation', () => {
  const digital = { hasPhysicalItems: false, paymentStatus: 'paid' as const };
  assert.equal(canRequestReturn('confirmed', digital), true);
  assert.equal(canRequestReturn('processing', digital), true);
  assert.equal(canRequestReturn('delivered', digital), true);
  assert.equal(canRequestReturn('pending', digital), false);
});

test('the timeline follows the physical fulfilment steps', () => {
  const shipped = orderTimeline('shipped');
  assert.deepEqual(
    shipped.map((step) => [step.key, step.state]),
    [
      ['pending', 'done'],
      ['confirmed', 'done'],
      ['processing', 'done'],
      ['shipped', 'current'],
      ['delivered', 'todo'],
    ],
  );
  assert.equal(orderTimeline('pending')[0]?.state, 'current');
  assert.deepEqual(
    orderTimeline('delivered').map((step) => step.state),
    ['done', 'done', 'done', 'done', 'current'],
  );
  assert.deepEqual(orderTimeline('cancelled'), []);
});

test('non-shipping orders jump to delivered once confirmed', () => {
  const timeline = orderTimeline('confirmed', false);
  assert.equal(timeline.filter((step) => step.state === 'done').length, 4);
  assert.equal(timeline.at(-1)?.state, 'current');
});

test('terminal statuses and filters', () => {
  assert.equal(isTerminalOrderStatus('delivered'), true);
  assert.equal(isTerminalOrderStatus('cancelled'), true);
  assert.equal(isTerminalOrderStatus('shipped'), false);
  assert.ok(ORDER_STATUS_FILTERS.length >= 5);
  assert.equal(ORDER_STATUS_FILTERS[0]?.key, 'all');
});

test('orderListProgress derives the card tracker from the order itself', () => {
  const physical = {
    status: 'processing',
    items: [{ fulfillmentType: 'physical' }, { fulfillmentType: 'digital' }],
  };
  assert.deepEqual(
    orderListProgress(physical).map((step) => [step.key, step.state]),
    [
      ['pending', 'done'],
      ['confirmed', 'done'],
      ['processing', 'current'],
      ['shipped', 'todo'],
      ['delivered', 'todo'],
    ],
  );
});

test('orderListProgress promises no parcel for digital-only orders', () => {
  const digital = { status: 'confirmed', items: [{ fulfillmentType: 'digital' }] };
  const timeline = orderListProgress(digital);
  assert.equal(timeline.filter((step) => step.state === 'done').length, 4);
  assert.equal(timeline.at(-1)?.state, 'current');
});

test('orderListProgress is empty for off-timeline statuses so the card keeps its sentence', () => {
  assert.deepEqual(orderListProgress({ status: 'cancelled', items: [{ fulfillmentType: 'physical' }] }), []);
  assert.deepEqual(orderListProgress({ status: 'refund_requested', items: [{ fulfillmentType: 'physical' }] }), []);
  assert.deepEqual(orderListProgress({ status: 'refunded', items: [] }), []);
});

test('orderListProgress never crashes on a status the wire invented', () => {
  assert.deepEqual(orderListProgress({ status: 'some_new_status', items: [{ fulfillmentType: 'physical' }] }), []);
  assert.deepEqual(orderListProgress({ status: '', items: [] }), []);
});
