import test from 'node:test';
import assert from 'node:assert/strict';
import { hapticsPlatformEnabled } from './haptics-logic';

test('hapticsPlatformEnabled: native platforms get haptics', () => {
  assert.equal(hapticsPlatformEnabled('ios'), true);
  assert.equal(hapticsPlatformEnabled('android'), true);
});

test('hapticsPlatformEnabled: web/windows/mac/test environments are silent no-ops', () => {
  assert.equal(hapticsPlatformEnabled('web'), false);
  assert.equal(hapticsPlatformEnabled('windows'), false);
  assert.equal(hapticsPlatformEnabled('macos'), false);
  assert.equal(hapticsPlatformEnabled(undefined), false);
  assert.equal(hapticsPlatformEnabled(null), false);
  assert.equal(hapticsPlatformEnabled(''), false);
});
