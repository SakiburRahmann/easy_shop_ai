import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTrackedTimeline, type OrderStatusEvent } from './order-status';

const HISTORY: OrderStatusEvent[] = [
  { id: 'e1', fromStatus: null, toStatus: 'pending', note: '', createdAt: '2026-12-06T10:00:00Z' },
  { id: 'e2', fromStatus: 'pending', toStatus: 'confirmed', note: 'Payment captured', createdAt: '2026-12-06T10:05:00Z' },
  { id: 'e3', fromStatus: 'confirmed', toStatus: 'shipped', note: '', createdAt: '2026-12-06T12:00:00Z' },
];

test('real transition timestamps are attached to each fulfilment step', () => {
  const entries = buildTrackedTimeline('shipped', '2026-12-06T09:59:00Z', HISTORY);
  assert.equal(entries.length, 5);
  const [placed, confirmed, processing, shipped, delivered] = entries;
  assert.ok(placed && confirmed && processing && shipped && delivered, 'five steps expected');
  assert.equal(placed.state, 'done');
  assert.equal(placed.at, '2026-12-06T10:00:00Z');
  assert.equal(confirmed.state, 'done');
  assert.equal(confirmed.at, '2026-12-06T10:05:00Z');
  assert.equal(confirmed.note, 'Payment captured');
  assert.equal(processing.state, 'done');
  assert.equal(processing.at, undefined);
  assert.equal(shipped.state, 'current');
  assert.equal(shipped.at, '2026-12-06T12:00:00Z');
  assert.equal(delivered.state, 'todo');
  assert.equal(delivered.at, undefined);
});

test('orders placed before migration 2005 still render the full tracker', () => {
  const entries = buildTrackedTimeline('shipped', '2026-12-01T09:00:00Z', []);
  assert.equal(entries.length, 5);
  const [placed, confirmed] = entries;
  assert.ok(placed && confirmed, 'steps expected');
  // "Placed" falls back to the order's own createdAt.
  assert.equal(placed.at, '2026-12-01T09:00:00Z');
  assert.equal(confirmed.at, undefined);
  assert.ok(entries.every((entry) => entry.note === undefined));
});

test('cancelled orders render their real transition trail with notes', () => {
  const history: OrderStatusEvent[] = [
    ...HISTORY,
    { id: 'e4', fromStatus: 'shipped', toStatus: 'cancelled', note: 'Buyer cancelled before delivery', createdAt: '2026-12-06T13:00:00Z' },
  ];
  const entries = buildTrackedTimeline('cancelled', null, history);
  assert.equal(entries.length, 4);
  const [placed, confirmed, shipped, cancelled] = entries;
  assert.ok(placed && confirmed && shipped && cancelled, 'trail entries expected');
  assert.equal(placed.label, 'Placed');
  assert.equal(placed.state, 'done');
  assert.equal(shipped.state, 'done');
  assert.equal(cancelled.label, 'Cancelled');
  assert.equal(cancelled.state, 'current');
  assert.equal(cancelled.note, 'Buyer cancelled before delivery');
  assert.equal(cancelled.at, '2026-12-06T13:00:00Z');
});

test('malformed history rows are dropped instead of crashing the order page', () => {
  const dirty = [
    null,
    'nope',
    { id: 'bad-empty', toStatus: '', createdAt: '2026-12-06T00:00:00Z' },
    { id: 'bad-unknown', toStatus: 'teleported', createdAt: '2026-12-06T00:00:00Z' },
    { id: 'bad-no-ts', toStatus: 'confirmed' },
    ...HISTORY,
  ] as unknown as OrderStatusEvent[];
  const entries = buildTrackedTimeline('confirmed', null, dirty);
  // bad-unknown and bad-empty dropped; bad-no-ts survives without a timestamp.
  assert.equal(entries.length, 5);
  const confirmed = entries[1];
  assert.ok(confirmed, 'confirmed step expected');
  assert.equal(confirmed.state, 'current');
  assert.equal(confirmed.at, '2026-12-06T10:05:00Z');
});

test('digital orders reach Delivered and carry their confirmed time', () => {
  const entries = buildTrackedTimeline('confirmed', '2026-12-06T09:59:00Z', HISTORY, false);
  assert.equal(entries.length, 5);
  const delivered = entries[4];
  assert.ok(delivered, 'delivered step expected');
  assert.equal(delivered.state, 'current');
  assert.equal(delivered.at, undefined);
  const confirmed = entries[1];
  assert.ok(confirmed, 'confirmed step expected');
  assert.equal(confirmed.at, '2026-12-06T10:05:00Z');
});
