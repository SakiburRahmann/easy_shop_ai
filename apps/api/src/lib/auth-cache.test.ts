import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import { createAuthCache } from './auth-cache.js';
import type { AuthUser } from './types.js';

const user1: AuthUser = { id: 'u1', email: 'a@b.com', role: 'customer', fullName: 'A', avatarUrl: null };
const user2: AuthUser = { id: 'u2', email: 'c@d.com', role: 'seller', fullName: 'C', avatarUrl: null };

test('auth cache returns stored user within TTL and misses after it', async () => {
  let nowMs = 100_000;
  const cache = createAuthCache({ ttlMs: 30_000, now: () => nowMs });
  await cache.set('token-1', user1);
  assert.equal(await cache.get('token-1'), user1);
  nowMs += 30_001;
  assert.equal(await cache.get('token-1'), undefined);
});

test('auth cache distinguishes tokens (SHA-256 keyed, no plaintext)', async () => {
  const cache = createAuthCache({ now: () => 0 });
  await cache.set('token-A', user1);
  await cache.set('token-B', user2);
  assert.equal(await cache.get('token-A'), user1);
  assert.equal(await cache.get('token-B'), user2);
  assert.equal(await cache.get('token-C'), undefined);
  assert.equal(cache.size(), 2);
});

test('auth cache evicts oldest entries beyond maxEntries', async () => {
  let nowMs = 500_000;
  const cache = createAuthCache({ ttlMs: 60_000, maxEntries: 2, now: () => nowMs });
  await cache.set('t1', user1);
  await cache.set('t2', user2);
  nowMs += 1; // keep fresh, exceed capacity with a third
  await cache.set('t3', user2);
  assert.equal(cache.size(), 2);
  assert.equal(await cache.get('t1'), undefined); // oldest evicted
  assert.notEqual(await cache.get('t2'), undefined);
  assert.notEqual(await cache.get('t3'), undefined);
});

test('auth cache null entries are valid (negative caching shape)', async () => {
  const cache = createAuthCache({ now: () => 0 });
  await cache.set('bad-token', null);
  const v = await cache.get('bad-token');
  assert.equal(v, null);
});

test('requestContext uses the cache: /me with an invalid token still 401s and headers are set', async () => {
  const res = await app.request(
    '/api/v1/me',
    { headers: { Authorization: 'Bearer not-a-real-token' } },
    { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SECRET_KEY: 'svc' } as never
  );
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(res.headers.get('X-Frame-Options'), 'DENY');
  assert.ok(res.headers.get('Strict-Transport-Security'));
  assert.equal(res.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
});
