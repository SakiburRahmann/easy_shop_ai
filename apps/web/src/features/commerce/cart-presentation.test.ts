import test from 'node:test';
import assert from 'node:assert/strict';
import { freeShippingProgress, isOutsideViewport } from './cart-presentation';

test('freeShippingProgress reports an empty cart with nothing filled', () => {
  assert.deepEqual(freeShippingProgress(0, 5000), { percent: 0, remainingCents: 5000, unlocked: false });
  // Negative totals (a malformed cart) must not produce a negative fill.
  assert.deepEqual(freeShippingProgress(-900, 5000), { percent: 0, remainingCents: 5000, unlocked: false });
});

test('freeShippingProgress fills proportionally and reports what is still missing', () => {
  assert.deepEqual(freeShippingProgress(2500, 5000), { percent: 50, remainingCents: 2500, unlocked: false });
  assert.deepEqual(freeShippingProgress(1250, 5000), { percent: 25, remainingCents: 3750, unlocked: false });
  assert.deepEqual(freeShippingProgress(1000, 3000), { percent: 33, remainingCents: 2000, unlocked: false });
});

test('freeShippingProgress never shows a full bar before the threshold is reached', () => {
  const justShort = freeShippingProgress(4999, 5000);
  assert.equal(justShort.unlocked, false);
  assert.equal(justShort.percent, 99);
  assert.equal(justShort.remainingCents, 1);

  const tiny = freeShippingProgress(1, 5000);
  assert.equal(tiny.percent, 1, 'anything in the cart should show a visible start');
  assert.equal(tiny.unlocked, false);
});

test('freeShippingProgress unlocks exactly at the threshold and stays unlocked above it', () => {
  assert.deepEqual(freeShippingProgress(5000, 5000), { percent: 100, remainingCents: 0, unlocked: true });
  assert.deepEqual(freeShippingProgress(99999, 5000), { percent: 100, remainingCents: 0, unlocked: true });
});

test('freeShippingProgress rounds fractional cents and tolerates a zero threshold', () => {
  assert.deepEqual(freeShippingProgress(2499.7, 5000), { percent: 50, remainingCents: 2501, unlocked: false });
  // A 0 threshold would divide by zero; it is treated as 1 cent so the bar is unlocked.
  assert.equal(freeShippingProgress(0, 0).unlocked, false);
  assert.equal(freeShippingProgress(50, 0).unlocked, true);
});

test('isOutsideViewport is false while the element is partly on screen', () => {
  assert.equal(isOutsideViewport(0, 40, 800), false, 'top edge');
  assert.equal(isOutsideViewport(100, 300, 800), false, 'middle');
  assert.equal(isOutsideViewport(760, 800, 800), false, 'bottom edge');
  assert.equal(isOutsideViewport(790, 900, 800), false, 'partly below the fold');
});

test('isOutsideViewport is true only when the element is fully above or below the screen', () => {
  assert.equal(isOutsideViewport(-120, -20, 800), true, 'scrolled past');
  assert.equal(isOutsideViewport(-20, 0, 800), true, 'bottom edge exactly at the top of the viewport');
  assert.equal(isOutsideViewport(800, 900, 800), true, 'starts below the fold');
  assert.equal(isOutsideViewport(801, 900, 800), true, 'further below');
});

test('isOutsideViewport ignores an unknown viewport height instead of hiding the bar', () => {
  assert.equal(isOutsideViewport(800, 900, 0), false);
  assert.equal(isOutsideViewport(-50, -10, -1), false);
});
