import type { MiddlewareHandler } from 'hono';
import { jsonError } from './errors.js';
import type { AppEnv } from './types.js';

/**
 * Rate limiting: three layers, ALWAYS all engaged (until one denies).
 *
 * Layer 0 — Durable Object limiter (production): the AUTHORITATIVE,
 * strongly consistent counter that holds across isolates AND colos
 * (lib/rate-limit-do.ts). Denies over-limit requests; allows everything
 * under the limit through to the layers below.
 *
 * Layer 1 — Cloudflare Rate Limiting binding (production): edge-wide
 * counters WHERE THE BINDING WORKS (see wrangler.toml [[unsafe.bindings]]).
 *
 * Layer 2 — in-memory sliding window (per-isolate): runs on EVERY request,
 * including ones the layers above just passed. This is deliberate.
 *
 * Why layers 0/2 both exist (live evidence, 2026-12-06): after deploying
 * the bindings, a 30-request burst to one store-lead route from a single
 * vantage saw 30x 201 and ZERO 429s against a 10/min limit — the binding's
 * `simple` mode can return success:true indefinitely from some colos on
 * workers.dev (known, still-open Cloudflare bug:
 * cloudflare/developer-platform issue #123; two matching community
 * reports), and Cloudflare's isolate spreading means per-isolate counters
 * rarely accumulate 10 hits on ONE isolate. The Durable Object closes the
 * real hole; the binding and in-memory layers stay as cheap defense in
 * depth. A misbehaving lower layer can only make limits STRICTER here,
 * never looser.
 *
 * In dev/test (no DO, no binding) the in-memory window is the limiter.
 *
 * `now` is injectable so unit tests can drive the clock deterministically.
 */
export interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

/** Minimal shape of a DurableObjectNamespace so tests can mock it. */
export interface RateLimitDoNamespace {
  idFromName(name: string): { toString(): string };
  get(id: { toString(): string }): {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  };
}

export interface RateLimitOptions {
  /** Logical name, part of the store key (e.g. 'auth-signup'). */
  bucket: string;
  /** Requests allowed per window per client IP. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Env key of the AUTHORITATIVE Durable Object limiter (optional). */
  doEnvKey?: string;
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
  const { windowMs, max, bucket, bindingEnvKey, doEnvKey, now = Date.now } = options;
  const store = new Map<string, number[]>();

  const middleware: MiddlewareHandler<AppEnv> = async (c, next) => {
    // Never count CORS preflights.
    if (c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const key = `${bucket}:${clientIp(c)}`;
    // Per-request layer-verdict trace (cheap observability; skipped on GET/HEAD
    // so cached browser-facing responses stay clean).
    const trace: string[] = [];
    const rl = c.req.method === 'GET' || c.req.method === 'HEAD'
      ? undefined
      : (value: string) => {
          trace.push(value);
          c.header('X-RateLimit-Debug', trace.join('|'));
        };

    // 0. Durable Object limiter (production): AUTHORITATIVE cross-isolate and
    //    cross-colo counter — the ONLY layer that actually holds a global
    //    limit (see lib/rate-limit-do.ts for the live evidence). DO deny ->
    //    429 now; DO allow/unavailable -> the remaining layers still run.
    const envRecord = c.env as unknown as Record<string, unknown> | undefined;
    const doNamespace = doEnvKey
      ? (envRecord?.[doEnvKey] as RateLimitDoNamespace | undefined)
      : undefined;
    if (!doNamespace) {
      rl?.('do-missing');
    } else if (typeof doNamespace.idFromName === 'function' && typeof doNamespace.get === 'function') {
      try {
        const id = doNamespace.idFromName(bucket);
        const stub = doNamespace.get(id);
        const doUrl =
          `https://rate-limit.do/limit?key=${encodeURIComponent(key)}` +
          `&max=${max}&windowMs=${windowMs}`;
        const doRes = await stub.fetch(doUrl);
        if (doRes.ok) {
          const doVerdict = (await doRes.json()) as { success?: boolean };
          if (doVerdict.success === false) {
            rl?.('do-deny');
            const retryAfterSec = Math.max(1, Math.ceil(windowMs / 1000));
            c.header('Retry-After', String(retryAfterSec));
            return jsonError(
              c,
              429,
              'RATE_LIMITED',
              `Too many requests for ${bucket}. Please retry in ${retryAfterSec} second(s).`
            );
          }
          rl?.('do-allow');
          // success:true -> the remaining layers still run (defense in depth).
        } else {
          rl?.(`do-transport-${doRes.status}`);
          console.warn(`[rate-limit] DO transport ${doRes.status} for bucket ${bucket} key ${key}`);
        }
      } catch (err) {
        rl?.('do-error');
        console.warn(
          `[rate-limit] DO degraded for bucket ${bucket} key ${key}:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    } else {
      rl?.('do-badshape');
    }

    // 1. Edge-wide binding (production): an ADDITIONAL gate, never a bypass.
    //    binding deny -> 429 now; binding allow/errored -> in-memory still runs.
    const binding = bindingEnvKey
      ? (envRecord?.[bindingEnvKey] as RateLimitBinding | undefined)
      : undefined;
    if (binding && typeof binding.limit === 'function') {
      try {
        const verdict = await binding.limit({ key });
        if (!verdict.success) {
          rl?.('binding-deny');
          const retryAfterSec = Math.max(1, Math.ceil(windowMs / 1000));
          c.header('Retry-After', String(retryAfterSec));
          return jsonError(
            c,
            429,
            'RATE_LIMITED',
            `Too many requests for ${bucket}. Please retry in ${retryAfterSec} second(s).`
          );
        }
        rl?.('binding-allow');
      } catch (err) {
        rl?.('binding-error');
        console.warn(
          `[rate-limit] binding degraded for bucket ${bucket}:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    } else {
      rl?.('binding-missing');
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
      rl?.('memory-deny');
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
    rl?.('memory-allow');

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
