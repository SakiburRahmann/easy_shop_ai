import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_STEP,
  isKnownOrderStatus,
  orderListProgress,
  orderTimeline,
} from './order-progress';

const labels = (entries: ReturnType<typeof orderListProgress>) => entries.map((e) => e.label);
const states = (entries: ReturnType<typeof orderListProgress>) => entries.map((e) => e.state);

test('physical order renders the full 5-step timeline with the current step marked', () => {
  const order = {
    status: 'pending',
    items: [{ fulfillmentType: 'physical' }],
  };
  const progress = orderListProgress(order);
  assert.deepEqual(labels(progress), ['Placed', 'Confirmed', 'Processing', 'Shipped', 'Delivered']);
  assert.deepEqual(states(progress), ['current', 'todo', 'todo', 'todo', 'todo']);
});

test('physical shipped order marks Placed/Confirmed/Processing done and Shipped current', () => {
  const progress = orderListProgress({
    status: 'shipped',
    items: [{ fulfillmentType: 'physical' }],
  });
  assert.deepEqual(states(progress), ['done', 'done', 'done', 'current', 'todo']);
});

test('physical delivered order marks every step done', () => {
  const progress = orderListProgress({
    status: 'delivered',
    items: [{ fulfillmentType: 'physical' }, { fulfillmentType: 'digital' }],
  });
  assert.deepEqual(states(progress), ['done', 'done', 'done', 'done', 'current']);
});

test('digital/service orders never promise a parcel: Delivered once confirmed', () => {
  // confirmed digital order -> jumps straight to Delivered being current
  const confirmedDigital = orderListProgress({
    status: 'confirmed',
    items: [{ fulfillmentType: 'digital' }],
  });
  assert.deepEqual(states(confirmedDigital), ['done', 'done', 'done', 'done', 'current']);
  // processing service booking -> same no-parcel rule
  const processingService = orderListProgress({
    status: 'processing',
    items: [{ fulfillmentType: 'service' }],
  });
  assert.deepEqual(states(processingService), ['done', 'done', 'done', 'done', 'current']);
  // pending digital order -> web's rule is verbatim Math.max(step, 4), so even
  // a pending digital order shows Delivered as the current step; mobile keeps
  // byte-parity with that decision (parity over preference).
  const pendingDigital = orderListProgress({
    status: 'pending',
    items: [{ fulfillmentType: 'digital' }],
  });
  assert.deepEqual(states(pendingDigital), ['done', 'done', 'done', 'done', 'current']);
});

test('orderListProgress promises no parcel for digital-only orders (web #402 assertion mirrored)', () => {
  const digital = { status: 'confirmed', items: [{ fulfillmentType: 'digital' }] };
  const timeline = orderListProgress(digital);
  assert.equal(timeline.filter((step) => step.state === 'done').length, 4);
  assert.equal(timeline[timeline.length - 1]?.state, 'current');
});

test('mixed carts with any physical item keep the physical timeline', () => {
  const progress = orderListProgress({
    status: 'processing',
    items: [{ fulfillmentType: 'digital' }, { fulfillmentType: 'physical' }],
  });
  assert.deepEqual(states(progress), ['done', 'done', 'current', 'todo', 'todo']);
});

test('off-timeline statuses return [] so the card keeps its honest badge', () => {
  for (const status of ['cancelled', 'refund_requested', 'refunded'] as const) {
    assert.equal(
      orderListProgress({ status, items: [{ fulfillmentType: 'physical' }] }).length,
      0,
      `${status} must not render a tracker`,
    );
    assert.equal(ORDER_STATUS_STEP[status], null);
  }
});

test('unknown runtime statuses return [] (caller keeps the honest sentence)', () => {
  assert.equal(orderListProgress({ status: 'mystery_state', items: [] }).length, 0);
  assert.equal(isKnownOrderStatus('mystery_state'), false);
  assert.equal(isKnownOrderStatus('processing'), true);
});

test('empty items list is treated as non-physical (no parcel promised)', () => {
  const progress = orderListProgress({ status: 'confirmed', items: [] });
  assert.deepEqual(states(progress), ['done', 'done', 'done', 'done', 'current']);
});

test('orderTimeline matches orderListProgress for physical goods', () => {
  assert.deepEqual(
    orderTimeline('shipped', true),
    orderListProgress({ status: 'shipped', items: [{ fulfillmentType: 'physical' }] }),
  );
});

test('every known status carries a non-empty honest description', () => {
  const statuses = Object.keys(ORDER_STATUS_STEP) as Array<keyof typeof ORDER_STATUS_STEP>;
  for (const status of statuses) {
    assert.ok(
      ORDER_STATUS_DESCRIPTION[status].length > 10,
      `${status} description must be a real sentence`,
    );
  }
});
