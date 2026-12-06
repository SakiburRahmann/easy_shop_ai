// Low-entropy dummy fixtures throughout: shape-valid for the regex, obviously not real secrets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidGuestChatToken } from './chat-identity.js';

test('guest chat tokens from the web client are accepted', () => {
  assert.equal(isValidGuestChatToken('guest_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'), true);
  assert.equal(isValidGuestChatToken('GUEST_AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE'), true);
});

test('anything that is not a proper guest token is rejected', () => {
  assert.equal(isValidGuestChatToken(null), false);
  assert.equal(isValidGuestChatToken(undefined), false);
  assert.equal(isValidGuestChatToken(''), false);
  assert.equal(isValidGuestChatToken('guest_not-a-uuid'), false);
  assert.equal(isValidGuestChatToken('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'), false);
  assert.equal(isValidGuestChatToken("guest_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'; DROP TABLE profiles;--"), false);
});
