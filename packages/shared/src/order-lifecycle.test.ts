/**
 * ARCH-04 contract tests — the canonical order-lifecycle state machine.
 *
 * Pins the facts that previously lived in three hand-maintained copies (api
 * orders-policy.ts, web order-status.ts, mobile order-progress.ts) so the
 * shared module cannot drift from the behavior the surfaces shipped:
 *  - the 8-status vocabulary and its cancellable / terminal subsets
 *  - return eligibility: the structured verdict AND the derived UI boolean
 *    stay equivalent across the full status × physical × payment matrix
 *  - the fulfilment timeline: positions, the digital no-parcel rule, the
 *    honest copy
 *  - compile-time completeness pins (Record<OrderStatus, ...>)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderStatus } from './types.js';
import {
  CANCELLABLE_ORDER_STATUSES,
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_STEP,
  ORDER_STATUS_VALUES,
  OPEN_RETURN_STATUSES,
  TERMINAL_ORDER_STATUSES,
  TIMELINE_STEPS,
  canCancelOrder,
  canRequestReturn,
  isCancellableOrderStatus,
  isKnownOrderStatus,
  isReturnableOrder,
  isTerminalOrderStatus,
  orderListProgress,
  orderTimeline,
  statusAfterReturnRejection,
} from './order-lifecycle.js';

const ALL_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded'] as const;

// Compile-time pins: the exported Records really do cover every OrderStatus.
const stepPin: Record<OrderStatus, number | null> = ORDER_STATUS_STEP;
const labelPin: Record<OrderStatus, string> = ORDER_STATUS_LABEL;
const descriptionPin: Record<OrderStatus, string> = ORDER_STATUS_DESCRIPTION;
void stepPin; void labelPin; void descriptionPin;

test('ORDER_STATUS_VALUES is the complete 8-status lifecycle in order', () => {
  assert.deepEqual([...ORDER_STATUS_VALUES], [...ALL_STATUSES]);
  for (const status of ALL_STATUSES) {
    assert.ok(isKnownOrderStatus(status), status);
  }
  assert.equal(isKnownOrderStatus('mystery_state'), false);
  assert.equal(isKnownOrderStatus(''), false);
});

test('an order can be cancelled until the store ships it', () => {
  assert.deepEqual([...CANCELLABLE_ORDER_STATUSES], ['pending', 'confirmed', 'processing']);
  for (const status of ['pending', 'confirmed', 'processing'] as const) {
    assert.equal(isCancellableOrderStatus(status), true, status);
    assert.equal(canCancelOrder(status), true, status);
  }
  for (const status of ['shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded'] as const) {
    assert.equal(isCancellableOrderStatus(status), false, status);
    assert.equal(canCancelOrder(status), false, status);
  }
  // api-shaped: untrusted input must be rejected, not crash
  assert.equal(isCancellableOrderStatus(undefined), false);
  assert.equal(isCancellableOrderStatus(null), false);
  assert.equal(isCancellableOrderStatus(42), false);
  assert.equal(isCancellableOrderStatus({}), false);
});

test('terminal statuses are delivered, cancelled and refunded — nothing after them', () => {
  assert.deepEqual([...TERMINAL_ORDER_STATUSES], ['delivered', 'cancelled', 'refunded']);
  assert.equal(isTerminalOrderStatus('delivered'), true);
  assert.equal(isTerminalOrderStatus('cancelled'), true);
  assert.equal(isTerminalOrderStatus('refunded'), true);
  for (const status of ['pending', 'confirmed', 'processing', 'shipped', 'refund_requested'] as const) {
    assert.equal(isTerminalOrderStatus(status), false, status);
  }
});

test('a rejected return puts the order back to the status it had before', () => {
  assert.equal(statusAfterReturnRejection('delivered'), 'delivered');
  assert.equal(statusAfterReturnRejection('shipped'), 'shipped');
  assert.equal(statusAfterReturnRejection('confirmed'), 'confirmed');
  assert.equal(statusAfterReturnRejection('pending'), 'pending');
});

test('closed or unknown previous statuses fall back to delivered', () => {
  for (const value of ['refund_requested', 'refunded', 'cancelled', '', null, undefined, 42]) {
    assert.equal(statusAfterReturnRejection(value), 'delivered', String(value));
  }
});

test('isReturnableOrder enforces the physical vs digital/service eligibility matrix', () => {
  // physical orders: eligible only once shipped/delivered, otherwise cancel instead
  assert.deepEqual(
    isReturnableOrder('confirmed', { hasPhysicalItems: true, paymentStatus: 'paid' }),
    {
      ok: false,
      code: 'USE_CANCEL_INSTEAD',
      message: 'Cancel unshipped physical orders directly instead of requesting a return',
    }
  );
  assert.deepEqual(isReturnableOrder('shipped', { hasPhysicalItems: true, paymentStatus: 'paid' }), { ok: true });
  assert.deepEqual(isReturnableOrder('delivered', { hasPhysicalItems: true, paymentStatus: 'paid' }), { ok: true });

  // digital/service orders: eligible once confirmed, processing or delivered
  assert.deepEqual(isReturnableOrder('confirmed', { hasPhysicalItems: false, paymentStatus: 'paid' }), { ok: true });
  assert.deepEqual(isReturnableOrder('processing', { hasPhysicalItems: false, paymentStatus: 'paid' }), { ok: true });
  assert.deepEqual(isReturnableOrder('delivered', { hasPhysicalItems: false, paymentStatus: 'paid' }), { ok: true });
  assert.deepEqual(
    isReturnableOrder('pending', { hasPhysicalItems: false, paymentStatus: 'paid' }),
    {
      ok: false,
      code: 'USE_CANCEL_INSTEAD',
      message: 'Unconfirmed orders cannot be returned; cancel the order instead',
    }
  );

  // already open / already closed returns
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
  assert.deepEqual(
    isReturnableOrder('refunded', { hasPhysicalItems: true, paymentStatus: 'paid' }),
    { ok: false, code: 'RETURN_NOT_ALLOWED', message: 'A cancelled or refunded order cannot be returned' }
  );
  assert.deepEqual(
    isReturnableOrder('cancelled', { hasPhysicalItems: false, paymentStatus: 'paid' }),
    { ok: false, code: 'RETURN_NOT_ALLOWED', message: 'A cancelled or refunded order cannot be returned' }
  );

  // api-shaped: untrusted input degrades to a refusal, never a crash
  assert.equal(isReturnableOrder(undefined, { hasPhysicalItems: true, paymentStatus: undefined }).ok, false);
  assert.equal(isReturnableOrder(42, { hasPhysicalItems: true, paymentStatus: null }).ok, false);
});

test('canRequestReturn is EXACTLY isReturnableOrder(...).ok across the full matrix (the derivation pin)', () => {
  for (const status of ALL_STATUSES) {
    for (const hasPhysicalItems of [true, false]) {
      for (const paymentStatus of ['pending', 'paid', 'refunded', 'bogus', undefined, null]) {
        const options = { hasPhysicalItems, paymentStatus };
        assert.equal(
          canRequestReturn(status, options),
          isReturnableOrder(status, options).ok,
          `canRequestReturn(${status}, ${JSON.stringify(options)}) must equal the structured verdict`
        );
      }
    }
  }
  // spot-check the historic web expectations against the derived boolean
  const paid = { hasPhysicalItems: true, paymentStatus: 'paid' };
  const digital = { hasPhysicalItems: false, paymentStatus: 'paid' };
  assert.equal(canRequestReturn('delivered', paid), true);
  assert.equal(canRequestReturn('shipped', paid), true);
  assert.equal(canRequestReturn('confirmed', paid), false);
  assert.equal(canRequestReturn('pending', paid), false);
  assert.equal(canRequestReturn('refund_requested', paid), false);
  assert.equal(canRequestReturn('cancelled', paid), false);
  assert.equal(canRequestReturn('refunded', paid), false);
  assert.equal(canRequestReturn('delivered', { hasPhysicalItems: true, paymentStatus: 'refunded' }), false);
  assert.equal(canRequestReturn('confirmed', digital), true);
  assert.equal(canRequestReturn('processing', digital), true);
  assert.equal(canRequestReturn('delivered', digital), true);
  assert.equal(canRequestReturn('pending', digital), false);
});

test('OPEN_RETURN_STATUSES are the unresolved request states', () => {
  assert.deepEqual([...OPEN_RETURN_STATUSES], ['requested', 'approved']);
});

const labels = (entries: ReturnType<typeof orderListProgress>) => entries.map((e) => e.label);
const states = (entries: ReturnType<typeof orderListProgress>) => entries.map((e) => e.state);

test('physical order renders the full 5-step timeline with the current step marked', () => {
  const progress = orderListProgress({ status: 'pending', items: [{ fulfillmentType: 'physical' }] });
  assert.deepEqual(labels(progress), ['Placed', 'Confirmed', 'Processing', 'Shipped', 'Delivered']);
  assert.deepEqual(states(progress), ['current', 'todo', 'todo', 'todo', 'todo']);
});

test('physical shipped order marks Placed/Confirmed/Processing done and Shipped current', () => {
  assert.deepEqual(
    states(orderListProgress({ status: 'shipped', items: [{ fulfillmentType: 'physical' }] })),
    ['done', 'done', 'done', 'current', 'todo']
  );
});

test('physical delivered order marks every step done', () => {
  assert.deepEqual(
    states(orderListProgress({ status: 'delivered', items: [{ fulfillmentType: 'physical' }, { fulfillmentType: 'digital' }] })),
    ['done', 'done', 'done', 'done', 'current']
  );
});

test('digital/service orders never promise a parcel: Delivered once confirmed', () => {
  // confirmed digital order -> jumps straight to Delivered being current
  const confirmedDigital = orderListProgress({ status: 'confirmed', items: [{ fulfillmentType: 'digital' }] });
  assert.deepEqual(states(confirmedDigital), ['done', 'done', 'done', 'done', 'current']);
  // processing service booking -> same no-parcel rule
  const processingService = orderListProgress({ status: 'processing', items: [{ fulfillmentType: 'service' }] });
  assert.deepEqual(states(processingService), ['done', 'done', 'done', 'done', 'current']);
  // pending digital order -> the recorded rule is verbatim Math.max(step, 4), so even
  // a pending digital order shows Delivered as the current step (parity over preference).
  const pendingDigital = orderListProgress({ status: 'pending', items: [{ fulfillmentType: 'digital' }] });
  assert.deepEqual(states(pendingDigital), ['done', 'done', 'done', 'done', 'current']);
});

test('mixed carts with any physical item keep the physical timeline', () => {
  assert.deepEqual(
    states(orderListProgress({ status: 'processing', items: [{ fulfillmentType: 'digital' }, { fulfillmentType: 'physical' }] })),
    ['done', 'done', 'current', 'todo', 'todo']
  );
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
  assert.deepEqual(orderTimeline('cancelled'), []);
  assert.deepEqual(orderTimeline('refund_requested'), []);
});

test('unknown runtime statuses return [] (caller keeps the honest sentence)', () => {
  assert.equal(orderListProgress({ status: 'mystery_state', items: [] }).length, 0);
});

test('empty items list is treated as non-physical (no parcel promised)', () => {
  assert.deepEqual(states(orderListProgress({ status: 'confirmed', items: [] })), ['done', 'done', 'done', 'done', 'current']);
});

test('orderTimeline matches orderListProgress for physical goods', () => {
  assert.deepEqual(
    orderTimeline('shipped', true),
    orderListProgress({ status: 'shipped', items: [{ fulfillmentType: 'physical' }] }),
  );
});

test('ORDER_STATUS_STEP covers every status with the recorded timeline positions', () => {
  assert.deepEqual(ORDER_STATUS_STEP, {
    pending: 0,
    confirmed: 1,
    processing: 2,
    shipped: 3,
    delivered: 4,
    cancelled: null,
    refund_requested: null,
    refunded: null,
  });
});

test('TIMELINE_STEPS are the 5 on-timeline statuses in tracker vocabulary order', () => {
  assert.deepEqual(
    TIMELINE_STEPS.map((s) => s.key),
    ['pending', 'confirmed', 'processing', 'shipped', 'delivered'],
  );
  assert.deepEqual(TIMELINE_STEPS.map((s) => s.label), ['Placed', 'Confirmed', 'Processing', 'Shipped', 'Delivered']);
});

test('every status carries a real label and a real honest description', () => {
  for (const status of ALL_STATUSES) {
    assert.ok(ORDER_STATUS_LABEL[status].length > 0, `${status} label`);
    assert.ok(ORDER_STATUS_DESCRIPTION[status].length > 10, `${status} description must be a real sentence`);
  }
  assert.equal(ORDER_STATUS_LABEL.pending, 'Pending');
  assert.equal(ORDER_STATUS_LABEL.refund_requested, 'Return requested');
  assert.equal(ORDER_STATUS_DESCRIPTION.pending, 'Order placed, waiting for the store to confirm.');
});
