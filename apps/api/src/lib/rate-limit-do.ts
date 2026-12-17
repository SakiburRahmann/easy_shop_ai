import type { DurableObjectState } from '@cloudflare/workers-types';

/**
 * Authoritative cross-isolate rate limiter, backed by a Durable Object.
 *
 * Why this exists (live evidence, 2026-12-06): a 30-request burst to one
 * store-lead route saw 30x 201 and ZERO 429s against a 10/min limit even with
 * both the Cloudflare ratelimit binding deployed AND the in-memory brake
 * restored. The binding's `simple` mode silently over-allows from some colos
 * (Cloudflare developer-platform#123), and Cloudflare spreads concurrent
 * requests across many Worker isolates, so a per-isolate counter never
 * accumulates 10 hits on ONE isolate. Only a single-threaded, strongly
 * consistent counter — a Durable Object — can enforce a real global limit.
 *
 * Semantics: fixed window per (key, windowStart). A burst that spans a window
 * boundary can admit up to 2x max — the same approximation the Cloudflare
 * binding makes. The DO is namespaced per bucket (idFromName(bucket)), so
 * each bucket owns its counters and its cleanup alarm.
 *
 * Storage lives in the DO's SQLite-backed KV store, so counters survive DO
 * hibernation/restart. This class intentionally does NOT extend the
 * `cloudflare:workers` DurableObject base class: plain classes work with the
 * classic fetch() interface and keep this file importable by the Node test
 * suite (tsx --test), where `cloudflare:workers` cannot resolve.
 *
 * The class is exported from the Worker entry point so wrangler registers it
 * for the `new_sqlite_classes` migration (free-plan DOs are SQLite-backed).
 */
export class RateLimiterDO {
  private state: DurableObjectState;
  private now: () => number;

  constructor(state: DurableObjectState, _env: unknown, now: () => number = Date.now) {
    this.state = state;
    this.now = now;
  }

  /** Classic fetch() surface: GET /limit?key=...&max=...&windowMs=... */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/limit') {
      return Response.json({ error: 'not found' }, { status: 404 });
    }
    const key = url.searchParams.get('key') ?? '';
    const max = Number(url.searchParams.get('max') ?? '0');
    const windowMs = Number(url.searchParams.get('windowMs') ?? '0');
    if (!key || !Number.isFinite(max) || max <= 0 || !Number.isFinite(windowMs) || windowMs <= 0) {
      return Response.json({ error: 'bad request' }, { status: 400 });
    }
    const success = await this.limit(key, max, windowMs);
    return Response.json({ success }, { headers: { 'content-type': 'application/json' } });
  }

  /**
   * Count one request for `key` against `max` per `windowMs` fixed window.
   * Strongly consistent: the DO runtime serializes access per instance.
   */
  async limit(key: string, max: number, windowMs: number): Promise<boolean> {
    const current = this.now();
    const windowStart = Math.floor(current / windowMs) * windowMs;
    const storageKey = `${key}:${windowStart}`;
    const count = (await this.state.storage.get<number>(storageKey)) ?? 0;
    if (count >= max) {
      // CI-2 (RFC 001 §2.1): structured deny record — the audited
      // `[PREFIX]` operational shape carries a single-line JSON payload so
      // Workers telemetry can parse the fields instead of scraping prose.
      console.warn(`[rate-limit-do] deny ${JSON.stringify({ key: storageKey, count, max, windowMs })}`);
      return false;
    }
    await this.state.storage.put(storageKey, count + 1);
    await this.rememberWindowMs(windowMs);
    await this.ensurePurgeAlarm(windowMs);
    return true;
  }

  /** Durable alarm hook: purges windows that ended at least two windows ago. */
  async alarm(): Promise<void> {
    await this.purgeExpired((await this.state.storage.get<number>('cfg:windowMs')) ?? 60_000);
  }

  private async rememberWindowMs(windowMs: number): Promise<void> {
    const stored = (await this.state.storage.get<number>('cfg:windowMs')) ?? 0;
    // Keep the LARGEST window seen: purging with a larger window is always
    // safe (never deletes a window that could still receive hits).
    if (windowMs > stored) {
      await this.state.storage.put('cfg:windowMs', windowMs);
    }
  }

  private async ensurePurgeAlarm(windowMs: number): Promise<void> {
    if ((await this.state.storage.getAlarm()) == null) {
      await this.state.storage.setAlarm(this.now() + Math.max(windowMs, 60_000));
    }
  }

  private async purgeExpired(windowMs: number): Promise<void> {
    const current = this.now();
    const cutoff = current - windowMs * 2;
    const stale: string[] = [];
    for (const storageKey of (await this.state.storage.list()).keys()) {
      if (storageKey === 'cfg:windowMs') continue;
      const tail = storageKey.slice(storageKey.lastIndexOf(':') + 1);
      const windowStart = Number(tail);
      if (Number.isFinite(windowStart) && windowStart < cutoff) stale.push(storageKey);
    }
    if (stale.length > 0) {
      await this.state.storage.delete(stale);
    }
    // Re-arm so cleanup keeps running under sustained traffic.
    await this.state.storage.setAlarm(current + Math.max(windowMs, 60_000));
  }
}
