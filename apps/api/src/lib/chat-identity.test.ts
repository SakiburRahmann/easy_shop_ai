import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidGuestChatToken } from './chat-identity.js';

test('guest chat tokens from the web client are accepted', () => {
  assert.equal(isValidGuestChatToken('guest_9f1d2c34-5a6b-4c8d-9e0f-1a2b3c4d5e6f'), true);
  assert.equal(isValidGuestChatToken('GUEST_9F1D2C34-5A6B-4C8D-9E0F-1A2B3C4D5E6F'), true);
});

test('anything that is not a proper guest token is rejected', () => {
  assert.equal(isValidGuestChatToken(null), false);
  assert.equal(isValidGuestChatToken(undefined), false);
  assert.equal(isValidGuestChatToken(''), false);
  assert.equal(isValidGuestChatToken('guest_not-a-uuid'), false);
  assert.equal(isValidGuestChatToken('9f1d2c34-5a6b-4c8d-9e0f-1a2b3c4d5e6f'), false);
  assert.equal(isValidGuestChatToken("guest_9f1d2c34-5a6b-4c8d-9e0f-1a2b3c4d5e6f'; DROP TABLE profiles;--"), false);
});
