import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChatIdentity } from './chat.js';

function fakeCtx(headers: Record<string, string>) {
  return {
    get: (key: 'user' | 'guestToken') => {
      if (key === 'user') return headers.authorization ? { id: 'u1', email: 'a@b.com', role: 'customer', fullName: 'A', avatarUrl: null } : null;
      return headers['x-guest-token'] ?? null;
    },
  };
}

test('guests chat with a guest token alone (no signup barrier)', () => {
  const identity = resolveChatIdentity(fakeCtx({ 'x-guest-token': 'guest-token-123' }));
  assert.equal(identity.user, null);
  assert.equal(identity.guestToken, 'guest-token-123');
});

test('signed-in shoppers resolve with their user', () => {
  const identity = resolveChatIdentity(fakeCtx({ authorization: 'Bearer jwt' }));
  assert.equal(identity.user?.id, 'u1');
});

test('no identity at all is rejected with a 401-class ApiError', () => {
  assert.throws(() => resolveChatIdentity(fakeCtx({})), (err: unknown) => {
    const e = err as { status?: number; message?: string };
    return e.status === 401 && /X-Guest-Token/.test(e.message ?? '');
  });
});
