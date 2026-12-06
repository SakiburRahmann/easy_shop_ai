import type { MiddlewareHandler } from 'hono';
import { jsonError } from './errors.js';
import type { AppEnv } from './types.js';

/**
 * Rate limiting: two layers, ALWAYS both engaged.
 *
 * Layer 1 — Cloudflare Rate Limiting binding (production): the `ratelimit`
 * bindings declared in wrangler.toml are backed by Cloudflare's edge-wide
 * counters, so limits hold ACROSS isolates WHERE THE BINDING WORKS.
 *
 * Layer 2 — in-memory sliding window (per-isolate): runs on EVERY request,
 * including ones the binding just passed. This is deliberate.
 *
 * Why layer 2 cannot be skipped (live evidence, 2026-12-06): after deploying
 * the bindings, a 28-request burst to one store-lead route from a single
 * vantage saw 28x 201 and ZERO 429s against a 10/min limit — the binding's
 * `simple` mode can return success:true indefinitely from some colos on
 * workers.dev (known, still-open Cloudflare bug: cloudflare/developer-platform
 * issue #123; two matching community reports). Treating binding success as a
 * bypass therefore DISABLED the per-isolate brake in affected colos. Verdict:
 * binding false -> 429 immediately; binding true/errored/missing -> the
 * in-memory window still runs. A broken binding can only ever make limits
 * STRICTER here, never looser. (A Durable Object authoritative limiter is the
 * proposed global fix; tracked in project history.)
 *
 * In-memory is also the only layer in `wrangler dev` and tests (no binding).
 *
 * `now` is injectable so unit tests can drive the clock deterministically.
 */
export interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export interface RateLimitOptions {
  /** Logical name, part of the store key (e.g. 'auth-signup'). */
  bucket: string;
  /** Requests allowed per window per client IP. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Env key of the ratelimit binding consulted as an extra edge-wide gate (optional). */
  bindingEnvKey?: string;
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
  const { windowMs, max, bucket, bindingEnvKey, now = Date.now } = options;
  const store = new Map<string, number[]>();

  const middleware: MiddlewareHandler<AppEnv> = async (c, next) => {
    // Never count CORS preflights.
    if (c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const key = `${bucket}:${clientIp(c)}`;

    // 1. Edge-wide binding (production): an ADDITIONAL gate, never a bypass.
    //    binding deny -> 429 now; binding allow/errored -> in-memory still runs.
    const binding = bindingEnvKey
      ? ((c.env as unknown as Record<string, RateLimitBinding | undefined>)[bindingEnvKey])
      : undefined;
    if (binding && typeof binding.limit === 'function') {
      try {
        const verdict = await binding.limit({ key });
        if (!verdict.success) {
          // Fixed-window binding: approximate the remaining wait with the
          // configured window (the verdict payload does not expose resetAt).
          const retryAfterSec = Math.max(1, Math.ceil(windowMs / 1000));
          c.header('Retry-After', String(retryAfterSec));
          return jsonError(
            c,
            429,
            'RATE_LIMITED',
            `Too many requests for ${bucket}. Please retry in ${retryAfterSec} second(s).`
          );
        }
        // success:true does NOT return here: the binding's simple mode can
        // silently over-allow (Cloudflare developer-platform#123), so the
        // per-isolate brake below always runs too. Defense in depth: a
        // misbehaving binding can only make limits stricter, never looser.
      } catch {
        // Binding unavailable/errored (wrangler dev, transient) — degrade to
        // the in-memory brake below rather than failing the request.
      }
    }

    // 2. In-memory sliding window (always engaged, every request).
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
