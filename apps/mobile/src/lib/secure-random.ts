/**
 * Cryptographically secure random identifiers for guest identity and
 * idempotency keys (audit D2, PR #295).
 *
 * `X-Guest-Token` and idempotency keys were minted from `Math.random()`,
 * which is not cryptographically secure: a predicted token is a capability
 * string for that guest's conversations and cart, and the token shape was
 * fully client-visible. New identifiers now use `expo-crypto` (the Expo
 * SDK's first-party crypto module; no hand-rolled entropy).
 *
 * `expo-crypto` is a native module, so it is imported lazily inside
 * try/catch — the same crash-proof pattern as lib/push.ts. In the app the
 * module always resolves; the fallback exists only so exotic non-native
 * environments (unit-test runners) keep working, and it is LOUD about not
 * being secure rather than pretending (charter 7.8 honesty).
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolved UUID factory; null until expo-crypto has been located. */
let uuidFactory: (() => string) | null = null;
let uuidFactoryResolved = false;

function resolveUuidFactory(): (() => string) | null {
  if (uuidFactoryResolved) return uuidFactory;
  uuidFactoryResolved = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-crypto') as {
      randomUUID?: () => string;
      getRandomBytes?: (byteLength: number) => Uint8Array;
    };
    if (typeof mod.randomUUID === 'function') {
      uuidFactory = () => mod.randomUUID!();
      return uuidFactory;
    }
    if (typeof mod.getRandomBytes === 'function') {
      uuidFactory = () => bytesToUuid(mod.getRandomBytes!(16));
      return uuidFactory;
    }
    return null;
  } catch {
    return null;
  }
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
    16,
    20
  )}-${hex.slice(20, 32)}`;
}

/**
 * A single random identifier (RFC 4122 v4-shaped). Falls back to an
 * INSECURE Math.random id only when the native crypto module is genuinely
 * unavailable, warning once — the caller contract is unchanged so a broken
 * native install degrades to old behavior instead of crashing the app.
 */
export function getSecureRandomUUID(): string {
  const factory = resolveUuidFactory();
  if (factory) return factory();
  if (!warnedInsecureFallback) {
    warnedInsecureFallback = true;
    console.warn(
      '[secure-random] expo-crypto unavailable — minting INSECURE fallback ids (audit D2 regression)'
    );
  }
  return insecureFallbackUuid();
}

let warnedInsecureFallback = false;

function insecureFallbackUuid(): string {
  // Last-resort compatibility shim, loud + logged; never used when the
  // native module is correctly installed.
  const hex = Array.from({ length: 32 }, () =>
    Math.floor(Math.random() * 16)
      .toString(16)
      .padStart(1, '0')
  ).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
    16,
    20
  )}-${hex.slice(20, 32)}`;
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
