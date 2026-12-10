import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderTimeline, type OrderStatusEventRow } from './commerce-helpers.js';

const ROWS: OrderStatusEventRow[] = [
  { id: 'e1', fromStatus: null, toStatus: 'pending', note: '', createdAt: '2026-12-06T10:00:00Z' },
  { id: 'e2', fromStatus: 'pending', toStatus: 'confirmed', note: 'Auto-confirm', createdAt: '2026-12-06T10:05:00Z' },
  { id: 'e3', fromStatus: 'confirmed', toStatus: 'shipped', note: '', createdAt: '2026-12-06T12:00:00Z' },
];

test('buildOrderTimeline maps statusHistory rows to display entries', () => {
  const entries = buildOrderTimeline(ROWS, 'shipped');
  assert.equal(entries.length, 3);
  const [first, second, third] = entries;
  assert.ok(first && second && third, 'three mapped entries expected');
  assert.equal(first.label, 'pending');
  assert.equal(second.label, 'pending → confirmed');
  assert.equal(second.detail, 'Auto-confirm');
  assert.equal(third.createdAt, '2026-12-06T12:00:00Z');
});

test('buildOrderTimeline degrades to the current status when events are missing', () => {
  assert.deepEqual(buildOrderTimeline([], 'processing'), [
    { id: 'current', label: 'processing', detail: '', createdAt: '' },
  ]);
  assert.deepEqual(buildOrderTimeline(undefined, 'delivered'), [
    { id: 'current', label: 'delivered', detail: '', createdAt: '' },
  ]);
  assert.deepEqual(buildOrderTimeline(null, ''), []);
});

test('buildOrderTimeline drops malformed rows instead of crashing the screen', () => {
  const dirty = [
    ...ROWS,
    null,
    { id: 'bad', fromStatus: 'x', toStatus: '', note: '', createdAt: '' },
  ] as unknown as OrderStatusEventRow[];
  const entries = buildOrderTimeline(dirty, 'shipped');
  assert.equal(entries.length, 3);
  assert.ok(entries.every((e) => e.label.length > 0));
});
