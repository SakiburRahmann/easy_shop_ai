import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEAR_BOTTOM_THRESHOLD_PX,
  isNearChatBottom,
} from './chat-scroll.js';

test('at the very bottom -> auto-scroll allowed', () => {
  assert.ok(
    isNearChatBottom({ offsetY: 800, contentHeight: 1200, viewportHeight: 400 })
  );
});

test('scrolled up reading history -> auto-scroll must NOT yank (audit D6)', () => {
  const far = isNearChatBottom({
    offsetY: 200,
    contentHeight: 1200,
    viewportHeight: 400,
  });
  assert.equal(far, false, '200px away (> 160 threshold) is a history reader');
});

test('just above the threshold boundary behaves predictably', () => {
  // distanceFromBottom = 1200 - 400 - 640 = 160 -> inside threshold
  assert.ok(
    isNearChatBottom({ offsetY: 640, contentHeight: 1200, viewportHeight: 400 })
  );
  // distanceFromBottom = 161 -> outside
  assert.equal(
    isNearChatBottom({ offsetY: 639, contentHeight: 1200, viewportHeight: 400 }),
    false
  );
});

test('content shorter than the viewport counts as at-the-bottom (degenerate layout)', () => {
  assert.ok(
    isNearChatBottom({ offsetY: 0, contentHeight: 250, viewportHeight: 400 }),
    'negative distance must never block an auto-scroll of an empty/short chat'
  );
});

test('non-finite offsets (first pass before layout) fail safe to no-scroll', () => {
  assert.equal(
    isNearChatBottom({
      offsetY: Number.NaN,
      contentHeight: 1200,
      viewportHeight: 400,
    }),
    false
  );
});

test('custom threshold is honored (tablet layouts may widen it)', () => {
  // distanceFromBottom = 1200 - 400 - 200 = 600: outside the 160 default…
  assert.equal(
    isNearChatBottom({ offsetY: 200, contentHeight: 1200, viewportHeight: 400 }),
    false
  );
  // …but inside a widened 700px threshold
  assert.ok(
    isNearChatBottom({
      offsetY: 200,
      contentHeight: 1200,
      viewportHeight: 400,
      thresholdPx: 700,
    })
  );
  assert.ok(NEAR_BOTTOM_THRESHOLD_PX >= 44, 'never below a touch-target scale');
});
