import test from 'node:test';
import assert from 'node:assert/strict';
import { staggerDelayMs } from './motion';
import { MOTION, SKELETON } from './theme';

test('staggerDelayMs: first item animates immediately', () => {
  assert.equal(staggerDelayMs(0), 0);
  assert.equal(staggerDelayMs(-1), 0);
});

test('staggerDelayMs: linear 45ms steps', () => {
  assert.equal(staggerDelayMs(1), MOTION.staggerMs);
  assert.equal(staggerDelayMs(3), 3 * MOTION.staggerMs);
});

test('staggerDelayMs: caps at index 8 so long lists stay responsive', () => {
  assert.equal(staggerDelayMs(8), 8 * MOTION.staggerMs);
  assert.equal(staggerDelayMs(50), 8 * MOTION.staggerMs);
  assert.equal(staggerDelayMs(999), 8 * MOTION.staggerMs);
});

test('staggerDelayMs: non-finite indices are treated as immediate', () => {
  assert.equal(staggerDelayMs(Number.NaN), 0);
  assert.equal(staggerDelayMs(Number.POSITIVE_INFINITY), 0);
});

test('staggerDelayMs: custom step is honored', () => {
  assert.equal(staggerDelayMs(2, 10), 20);
});

test('motion tokens: entrance timing stays in the 150-300ms native-app band', () => {
  assert.ok(MOTION.duration.base >= 150 && MOTION.duration.base <= 300);
  assert.ok(MOTION.duration.fast < MOTION.duration.base);
  assert.ok(MOTION.pressScale > 0.9 && MOTION.pressScale < 1);
});

test('skeleton tokens: pulse is a visible but subtle oscillation', () => {
  assert.ok(SKELETON.pulseFrom < SKELETON.pulseTo);
  assert.ok(SKELETON.pulseFrom >= 0.3 && SKELETON.pulseTo <= 1);
  assert.ok(SKELETON.pulseMs >= 500 && SKELETON.pulseMs <= 1500);
});
