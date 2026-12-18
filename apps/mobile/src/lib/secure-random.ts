/**
 * Cryptographically secure random identifiers for guest identity and
 * idempotency keys (audit D2, PR #295; fail-closed hardening 2026-12-19).
 *
 * `X-Guest-Token` and idempotency keys were minted from `Math.random()`,
 * which is not cryptographically secure: a predicted token is a capability
 * string for that guest's conversations and cart, and the token shape was
 * fully client-visible. Identifiers now come from a CSPRNG through a
 * resolver chain, and there is no insecure fallback anywhere:
 *
 *   1. `expo-crypto` — the Expo SDK's first-party crypto module. Always
 *      resolves in the shipped app (dev client, Expo Go, release APK):
 *      it is a bundled native module, not an optional dependency.
 *   2. `globalThis.crypto` (WebCrypto) — covers environments without the
 *      native module, notably the node:test/tsx unit-test runner (node
 *      exposes WebCrypto globally since v19) and any other standards-based
 *      runtime. Same CSPRNG class of entropy.
 *   3. Nothing available — FAIL CLOSED with a loud error. A guest token is
 *      a capability string: silently minting a predictable one would let a
 *      neighbor act on another guest's cart or read their chat history.
 *      Crashing honestly is strictly better, and the condition is
 *      unreachable in every environment this module actually runs in
 *      (both resolvers above cover it).
 *
 * The removal of the old `Math.random()` last-resort shim also closes the
 * CodeQL `js/insecure-randomness` alert at source — no triage-dismissal
 * needed because insecure entropy no longer exists in the file.
 *
 * `expo-crypto` is imported lazily inside try/catch — the same crash-proof
 * pattern as lib/push.ts — so resolution never breaks import time.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The UUID-producing surface each resolver may offer. */
export type CryptoUuidSource = {
  randomUUID?: () => string;
  getRandomBytes?: (byteLength: number) => Uint8Array;
  getRandomValues?: (bytes: Uint8Array) => Uint8Array;
};

/** Inputs to the resolver chain; null means "not available". */
export type UuidSourceCandidates = {
  /** expo-crypto module, or null when the native module cannot be loaded. */
  expo: CryptoUuidSource | null;
  /** WebCrypto global, or null when the runtime has none. */
  webCrypto: CryptoUuidSource | null;
};

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
    16,
    20
  )}-${hex.slice(20, 32)}`;
}

function uuidFromSource(source: CryptoUuidSource): (() => string) | null {
  if (typeof source.randomUUID === 'function') return () => source.randomUUID!();
  if (typeof source.getRandomBytes === 'function') {
    return () => bytesToUuid(source.getRandomBytes!(16));
  }
  if (typeof source.getRandomValues === 'function') {
    return () => bytesToUuid(source.getRandomValues!(new Uint8Array(16)));
  }
  return null;
}

/**
 * Pure resolver chain: first candidate that can produce UUIDs wins.
 * Deterministic and side-effect free so tests can inject fixtures for
 * every arm without stubbing runtime globals.
 */
export function pickUuidFactory(candidates: UuidSourceCandidates): (() => string) | null {
  if (candidates.expo) {
    const fromExpo = uuidFromSource(candidates.expo);
    if (fromExpo) return fromExpo;
  }
  if (candidates.webCrypto) {
    const fromWebCrypto = uuidFromSource(candidates.webCrypto);
    if (fromWebCrypto) return fromWebCrypto;
  }
  return null;
}

export const FAIL_CLOSED_MESSAGE =
  '[secure-random] no CSPRNG available (expo-crypto and WebCrypto both unreachable) — refusing to mint predictable guest-capability identifiers';

/**
 * Eagerly resolve a minter from the given candidates or fail closed with
 * {@link FAIL_CLOSED_MESSAGE}. `getSecureRandomUUID` wraps this with the
 * real sources and memoizes the resolution.
 */
export function createUuidMinter(candidates: UuidSourceCandidates): () => string {
  const factory = pickUuidFactory(candidates);
  if (!factory) throw new Error(FAIL_CLOSED_MESSAGE);
  return factory;
}

function loadExpoCrypto(): CryptoUuidSource | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-crypto') as CryptoUuidSource;
  } catch {
    return null;
  }
}

function getGlobalWebCrypto(): CryptoUuidSource | null {
  return (globalThis as { crypto?: CryptoUuidSource }).crypto ?? null;
}

let cachedMinter: (() => string) | null = null;

/**
 * A single random identifier (RFC 4122 v4-shaped). Resolves lazily once
 * through the CSPRNG chain and fails closed when no source exists — there
 * is deliberately no insecure fallback (see module doc).
 */
export function getSecureRandomUUID(): string {
  const minter = cachedMinter ?? (cachedMinter = createUuidMinter({
    expo: loadExpoCrypto(),
    webCrypto: getGlobalWebCrypto(),
  }));
  return minter();
}

/** Guest capability token — same `guest_<uuid>` shape the server already keys on. */
export function mintGuestToken(uuid: () => string = getSecureRandomUUID): string {
  return `guest_${uuid()}`;
}

/** Idempotency key — readable time prefix + crypto-entropy suffix. */
export function mintIdempotencyKey(
  now: () => number = () => Date.now(),
  uuid: () => string = getSecureRandomUUID
): string {
  return `idem_${now().toString(36)}_${uuid()}`;
}

/** Exported for tests/validation: true for a well-formed v4-shaped UUID string. */
export function isWellFormedUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
