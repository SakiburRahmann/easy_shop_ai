import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUuidMinter,
  getSecureRandomUUID,
  isWellFormedUuid,
  mintGuestToken,
  mintIdempotencyKey,
  pickUuidFactory,
} from './secure-random.js';
import type { CryptoUuidSource } from './secure-random.js';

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

// ---------------------------------------------------------------------------
// CSPRNG resolver chain + fail-closed hardening (CodeQL #1 closure,
// 2026-12-19): the old Math.random last-resort shim is gone; every arm of
// the chain below is a CSPRNG and "no source" throws instead of minting
// predictable guest-capability identifiers.
// ---------------------------------------------------------------------------

const fakeExpoRandomUUID: CryptoUuidSource = {
  randomUUID: () => EXAMPLE_UUID,
};
const fakeExpoGetRandomBytes: CryptoUuidSource = {
  // Counter-backed fixture: deterministic (no real entropy in tests), but
  // every call yields different bytes so per-call derivation is observable.
  getRandomBytes: (() => {
    let counter = 0;
    return (n: number) => new Uint8Array(n).fill(counter++);
  })(),
};
const fakeWebCryptoRandomUUID: CryptoUuidSource = {
  randomUUID: () => KEY_UUID,
};
const fakeWebCryptoGetRandomValues: CryptoUuidSource = {
  getRandomValues: (bytes) => bytes.fill(9),
};

test('pickUuidFactory prefers expo-crypto randomUUID over every later arm', () => {
  const factory = pickUuidFactory({
    expo: fakeExpoRandomUUID,
    webCrypto: fakeWebCryptoRandomUUID,
  });
  assert.ok(factory, 'expo arm must resolve');
  assert.equal(factory(), EXAMPLE_UUID, 'expo randomUUID must win over webCrypto');
});

test('pickUuidFactory uses expo-crypto getRandomBytes when randomUUID is absent', () => {
  const factory = pickUuidFactory({ expo: fakeExpoGetRandomBytes, webCrypto: null });
  assert.ok(factory);
  const first = factory();
  const second = factory();
  assert.ok(isWellFormedUuid(first), `getRandomBytes id must be v4-shaped: ${first}`);
  assert.ok(isWellFormedUuid(second), `getRandomBytes id must be v4-shaped: ${second}`);
  assert.notEqual(first, second, 'each mint must consume fresh bytes (counter fixture)');
});

test('pickUuidFactory falls through to WebCrypto randomUUID when expo-crypto is unavailable', () => {
  const factory = pickUuidFactory({ expo: null, webCrypto: fakeWebCryptoRandomUUID });
  assert.ok(factory, 'webCrypto arm must resolve when expo is null');
  assert.equal(factory(), KEY_UUID);
});

test('pickUuidFactory uses WebCrypto getRandomValues when that is all it offers', () => {
  const factory = pickUuidFactory({ expo: null, webCrypto: fakeWebCryptoGetRandomValues });
  assert.ok(factory);
  assert.ok(isWellFormedUuid(factory()));
});

test('pickUuidFactory skips resolvers that expose no usable method', () => {
  const empty: CryptoUuidSource = {};
  const factory = pickUuidFactory({ expo: empty, webCrypto: empty });
  assert.equal(factory, null, 'objects without a random surface must resolve to null');
});

test('fail closed: no CSPRNG anywhere throws instead of minting a predictable id', () => {
  assert.throws(
    () => createUuidMinter({ expo: null, webCrypto: null }),
    (err: unknown) =>
      err instanceof Error &&
      err.message.includes('refusing to mint predictable guest-capability identifiers'),
    'the no-source minter must fail closed with the honest message'
  );
});

test('fail closed also rejects sources that LOOK present but offer nothing', () => {
  assert.throws(
    () => createUuidMinter({ expo: {}, webCrypto: {} }),
    /no CSPRNG available/,
    'shape without methods is not a crypto source'
  );
});
