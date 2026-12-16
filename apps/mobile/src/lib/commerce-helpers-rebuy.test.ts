import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRebuyOutcome, toRebuyServiceSlot } from './commerce-helpers';

// Mobile mirror of apps/web/src/features/commerce/rebuy-helpers.test.ts — the
// OrderDetailScreen "Buy Again" action must behave byte-identically to the web
// order page's "Buy again" (same slot rebuild, same outcome summary).

test('toRebuyServiceSlot returns null when there is no usable slot', () => {
  assert.equal(toRebuyServiceSlot(null), null);
  assert.equal(toRebuyServiceSlot(undefined), null);
  // Runtime guard for a malformed API payload.
  assert.equal(toRebuyServiceSlot('2026-12-09' as unknown as Record<string, unknown>), null);
  assert.equal(toRebuyServiceSlot({}), null);
  // A start without an end (or the reverse) is not a bookable time.
  assert.equal(toRebuyServiceSlot({ date: '2026-12-10', startTime: '10:00' }), null);
  assert.equal(toRebuyServiceSlot({ date: '2026-12-10', endTime: '11:00' }), null);
  assert.equal(toRebuyServiceSlot({ startTime: '   ', endTime: '11:00' }), null);
});

test('toRebuyServiceSlot keeps the booked time so "buy again" re-books the same slot', () => {
  assert.deepEqual(toRebuyServiceSlot({ date: '2026-12-10', startTime: '10:00', endTime: '11:00', available: true }), {
    date: '2026-12-10',
    startTime: '10:00',
    endTime: '11:00',
    available: true,
  });
});

test('toRebuyServiceSlot trims times, drops extra keys and defaults availability', () => {
  assert.deepEqual(toRebuyServiceSlot({ date: ' 2026-12-10 ', startTime: ' 09:30 ', endTime: ' 10:30 ', id: 'slot-1' }), {
    date: '2026-12-10',
    startTime: '09:30',
    endTime: '10:30',
    available: true,
  });
  // An empty date is omitted rather than sent as "" to the cart API.
  assert.deepEqual(toRebuyServiceSlot({ date: '  ', startTime: '09:30', endTime: '10:30', available: false }), {
    startTime: '09:30',
    endTime: '10:30',
    available: false,
  });
});

test('toRebuyServiceSlot drops dayOfWeek exactly like the web reference (documented nuance)', () => {
  // Booked slots in practice carry a date; a recurring dayOfWeek-only slot is
  // rebuilt without the recurrence, identical to apps/web rebuy-helpers.
  assert.deepEqual(toRebuyServiceSlot({ dayOfWeek: 3, startTime: '10:00', endTime: '11:00' }), {
    startTime: '10:00',
    endTime: '11:00',
    available: true,
  });
});

test('summarizeRebuyOutcome reports an empty order without claiming success', () => {
  assert.deepEqual(summarizeRebuyOutcome(0, 0), {
    tone: 'warning',
    message: 'No items found in this order to re-add.',
  });
});

test('summarizeRebuyOutcome uses the error tone when nothing could be added', () => {
  assert.deepEqual(summarizeRebuyOutcome(0, 1), {
    tone: 'error',
    message: '1 item could not be added (unavailable or out of stock).',
  });
  assert.deepEqual(summarizeRebuyOutcome(0, 3), {
    tone: 'error',
    message: '3 items could not be added (unavailable or out of stock).',
  });
});

test('summarizeRebuyOutcome flags partial success as a warning', () => {
  assert.deepEqual(summarizeRebuyOutcome(1, 1), {
    tone: 'warning',
    message: 'Added 1 item to cart; 1 unavailable item skipped.',
  });
  assert.deepEqual(summarizeRebuyOutcome(2, 1), {
    tone: 'warning',
    message: 'Added 2 items to cart; 1 unavailable item skipped.',
  });
  assert.deepEqual(summarizeRebuyOutcome(1, 2), {
    tone: 'warning',
    message: 'Added 1 item to cart; 2 unavailable items skipped.',
  });
});

test('summarizeRebuyOutcome uses the success tone only when every item was added', () => {
  assert.deepEqual(summarizeRebuyOutcome(1, 0), { tone: 'success', message: 'Added 1 item to your cart.' });
  assert.deepEqual(summarizeRebuyOutcome(4, 0), { tone: 'success', message: 'Added 4 items to your cart.' });
});
