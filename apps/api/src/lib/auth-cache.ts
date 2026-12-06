import type { AuthUser } from '../lib/types.js';

/**
 * Short-TTL cache for the token -> AuthUser resolution done in
 * `requestContext`. Without it every authenticated request pays two Supabase
 * round-trips (GoTrue `getUser` + a profiles query) before the handler even
 * runs — noticeable on the seller dashboard where many calls fire back to
 * back.
 *
 * Trade-off: auth changes (role change, token revocation) take up to TTL to
 * propagate through the cache. 30 seconds is the accepted compromise; tokens
 * themselves stay valid for much longer.
 *
 * Tokens are stored as SHA-256 digests, never in plaintext. The cache is
 * per-isolate (Workers), LRU-capped, and the clock is injectable for tests.
 */
export interface AuthCache {
  get(token: string): Promise<AuthUser | null | undefined>;
  /** undefined = miss (no entry), null = negative entry (known-invalid token). */
  set(token: string, user: AuthUser | null): Promise<void>;
  clear(): Promise<void>;
  size(): number;
}

export interface AuthCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

const DEFAULT_TTL_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 1_000;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createAuthCache(options: AuthCacheOptions = {}): AuthCache {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const now = options.now ?? Date.now;

  // Map keeps insertion order -> evict-oldest gives LRU-ish behaviour.
  const entries = new Map<string, { user: AuthUser | null; expiresAt: number }>();

  async function evictIfNeeded(): Promise<void> {
    const current = now();
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= current) entries.delete(key);
    }
    while (entries.size > maxEntries) {
      const oldest = entries.keys().next();
      if (oldest.done) break;
      entries.delete(oldest.value);
    }
  }

  return {
    async get(token) {
      const key = await sha256Hex(token);
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        return undefined;
      }
      // Refresh insertion order so hot entries survive eviction.
      entries.delete(key);
      entries.set(key, entry);
      return entry.user;
    },

    async set(token, user) {
      const key = await sha256Hex(token);
      entries.delete(key);
      entries.set(key, { user, expiresAt: now() + ttlMs });
      await evictIfNeeded();
    },

    async clear() {
      entries.clear();
    },

    size() {
      return entries.size;
    },
  };
}

let singleton: AuthCache | null = null;

/** Shared cache instance for the API process (per-isolate). */
export function getAuthCache(): AuthCache {
  if (!singleton) {
    singleton = createAuthCache();
  }
  return singleton;
}
