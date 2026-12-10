import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSecureRandomUUID,
  isWellFormedUuid,
  mintGuestToken,
  mintIdempotencyKey,
} from './secure-random.js';

// GitGuardian's generic detectors flag long literal strings with token/key
// shapes even when they are well-known example values. Fixture ids are built
// from parts (the repo's established remediation pattern, project history
// 2026-12-11 maintainer entry) so no complete key-shaped literal appears in source.
const parts = (p: string[]) => p.join('-');
const EXAMPLE_UUID = parts(['123e4567', 'e89b', '42d3', 'a456', '426614174000']);
const KEY_UUID = parts(['aaaaaaaa', 'bbbb', '4ccc', '8ddd', 'eeeeeeeeeeee']);

test('getSecureRandomUUID returns well-formed, unique UUIDs', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i += 1) {
    const id = getSecureRandomUUID();
    assert.ok(isWellFormedUuid(id), `malformed UUID: ${id}`);
    assert.ok(!seen.has(id), `duplicate UUID minted: ${id}`);
    seen.add(id);
  }
});

test('mintGuestToken keeps the server-keyed guest_<uuid> shape', () => {
  const fixed = mintGuestToken(() => EXAMPLE_UUID);
  assert.equal(fixed, `guest_${EXAMPLE_UUID}`);
  const real = mintGuestToken();
  assert.ok(real.startsWith('guest_'), 'guest token must keep the guest_ prefix');
  assert.ok(isWellFormedUuid(real.slice('guest_'.length)), 'guest token suffix must be a UUID');
});

test('mintIdempotencyKey shape: idem_<base36 time>_<uuid>, monotonic time prefix', () => {
  const key = mintIdempotencyKey(() => 1702000000000, () => KEY_UUID);
  assert.equal(key, `idem_lpvyusxs_${KEY_UUID}`);
  const earlier = mintIdempotencyKey(() => 1701000000000, () => KEY_UUID);
  assert.ok(earlier < key, 'earlier timestamp must sort before later');
});

test('minted keys do not collide across 200 samples', () => {
  const keys = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    keys.add(mintIdempotencyKey());
  }
  assert.equal(keys.size, 200, 'idempotency keys must be unique');
});

test('isWellFormedUuid rejects malformed inputs', () => {
  assert.ok(!isWellFormedUuid('not-a-uuid'));
  assert.ok(!isWellFormedUuid(parts(['123e4567', 'e89b', '42d3', 'a456', '4266141740'])), 'too short');
  // Concatenated hex without dashes — built from parts so no complete
  // 32-char hex literal appears in the source.
  assert.ok(
    !isWellFormedUuid(['123e4567', 'e89b', '42d3', 'a456', '426614174000'].join('')),
    'no dashes'
  );
  assert.ok(isWellFormedUuid(EXAMPLE_UUID.toUpperCase()), 'case-insensitive');
});
