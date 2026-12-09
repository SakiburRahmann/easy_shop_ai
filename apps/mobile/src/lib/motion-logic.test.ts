import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENTRANCE,
  clamp01,
  easeOutCubic,
  entranceDelayForIndex,
  entranceProgressStyle,
  pressScaleForState,
} from './motion-logic.js';

test('clamp01 clamps non-finite and out-of-range progress', () => {
  assert.equal(clamp01(0), 0);
  assert.equal(clamp01(1), 1);
  assert.equal(clamp01(0.42), 0.42);
  assert.equal(clamp01(-3), 0);
  assert.equal(clamp01(7), 1);
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01(Number.POSITIVE_INFINITY), 1);
});

test('easeOutCubic hits exact endpoints and is monotonic', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  // 1 - (1-0.5)^3 = 1 - 0.125 = 0.875
  assert.equal(easeOutCubic(0.5), 0.875);
  let prev = -1;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const v = easeOutCubic(t);
    assert.ok(v >= prev, `easeOutCubic must be monotonic at t=${t}`);
    assert.ok(v >= 0 && v <= 1, `easeOutCubic must stay in [0,1] at t=${t}`);
    prev = v;
  }
});

test('entranceProgressStyle maps 0 -> hidden/offset and 1 -> visible/settled', () => {
  const hidden = entranceProgressStyle(0);
  assert.equal(hidden.opacity, 0);
  assert.equal(hidden.translateY, ENTRANCE.distance);

  const visible = entranceProgressStyle(1);
  assert.equal(visible.opacity, 1);
  assert.equal(visible.translateY, 0);
});

test('entranceProgressStyle eases translateY (mid-progress overshoots half-distance)', () => {
  const mid = entranceProgressStyle(0.5, 14);
  // eased 0.875 -> translateY = (1 - 0.875) * 14 = 1.75 (well under half of 14)
  assert.equal(mid.opacity, 0.875);
  assert.equal(mid.translateY, 1.75);
  assert.equal(mid.translateY < 14 / 2, true, 'ease-out must land most of the distance early');
});

test('entranceDelayForIndex staggers and caps long lists', () => {
  assert.equal(entranceDelayForIndex(undefined), 0);
  assert.equal(entranceDelayForIndex(null), 0);
  assert.equal(entranceDelayForIndex(0), 0);
  assert.equal(entranceDelayForIndex(1), ENTRANCE.staggerStepMs);
  assert.equal(entranceDelayForIndex(3), ENTRANCE.staggerStepMs * 3);
  assert.equal(entranceDelayForIndex(-5), 0, 'negative index treated as first paint');
  assert.equal(entranceDelayForIndex(2.7), Math.floor(2.7) * ENTRANCE.staggerStepMs);
  assert.equal(
    entranceDelayForIndex(999),
    ENTRANCE.maxStaggerDelayMs,
    'tail of long lists must not wait past the cap',
  );
  assert.equal(entranceDelayForIndex(5, 0), 0, 'step 0 means no stagger — animate together');
});

test('pressScaleForState honors reduce-motion and press state', () => {
  assert.equal(pressScaleForState(false, false), 1);
  assert.equal(pressScaleForState(true, false), 0.97);
  assert.equal(pressScaleForState(true, true), 1, 'reduce-motion must disable scale feedback');
  assert.equal(pressScaleForState(false, true), 1);
});
