import type { MiddlewareHandler } from 'hono';
import { jsonError } from './errors.js';
import type { AppEnv } from './types.js';

/**
 * In-memory sliding-window rate limiter.
 *
 * Scope note (Cloudflare Workers): each isolate keeps its own counters, so
 * limits are enforced per-isolate rather than globally. That is still an
 * effective abuse brake for expensive endpoints — AI routes call the paid
 * Gemini API, sign-up hits the GoTrue admin API — and Cloudflare's own WAF
 * sits in front of the Worker anyway.
 *
 * `now` is injectable so unit tests can drive the clock deterministically.
 */
export interface RateLimitOptions {
  /** Logical name, part of the store key (e.g. 'auth-signup'). */
  bucket: string;
  /** Requests allowed per window per client IP. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Injectable clock (ms). Defaults to Date.now. */
  now?: () => number;
}

export interface RateLimiter {
  middleware: MiddlewareHandler<AppEnv>;
  /** Exposed for tests and introspection; key -> timestamp queue. */
  store: Map<string, number[]>;
}

const MAX_STORE_KEYS = 10_000;
const TARGET_STORE_KEYS = 5_000;

function clientIp(c: { req: { header(name: string): string | undefined } }): string {
  const cf = c.req.header('CF-Connecting-IP');
  if (cf) return cf;
  const xff = c.req.header('X-Forwarded-For');
  if (xff) return xff.split(',')[0]!.trim() || 'unknown';
  return 'unknown';
}

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const { windowMs, max, bucket, now = Date.now } = options;
  const store = new Map<string, number[]>();

  const middleware: MiddlewareHandler<AppEnv> = async (c, next) => {
    // Never count CORS preflights.
    if (c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const key = `${bucket}:${clientIp(c)}`;
    const current = now();

    let timestamps = store.get(key);
    if (!timestamps) {
      timestamps = [];
      store.set(key, timestamps);
    }
    // Evict timestamps outside the sliding window.
    while (timestamps.length > 0 && timestamps[0]! <= current - windowMs) {
      timestamps.shift();
    }

    if (timestamps.length >= max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((timestamps[0]! + windowMs - current) / 1000)
      );
      c.header('Retry-After', String(retryAfterSec));
      return jsonError(
        c,
        429,
        'RATE_LIMITED',
        `Too many requests for ${bucket}. Please retry in ${retryAfterSec} second(s).`
      );
    }

    timestamps.push(current);

    // Guard against unbounded growth under distributed key floods.
    if (store.size > MAX_STORE_KEYS) {
      const cutoff = current - windowMs;
      for (const [k, v] of store) {
        if (v.length === 0 || v[v.length - 1]! <= cutoff) store.delete(k);
        if (store.size <= TARGET_STORE_KEYS) break;
      }
    }

    await next();
  };

  return { middleware, store };
}
