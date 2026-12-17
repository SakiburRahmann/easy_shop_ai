import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiterDO } from './rate-limit-do.js';
import { createRateLimiter, type RateLimitDoNamespace } from './rate-limit.js';

// ---------------------------------------------------------------------------
// Mock DurableObjectState.storage (KV surface used by RateLimiterDO)

class MockStorage {
  private map = new Map<string, unknown>();
  alarm: number | null = null;
  async get<T>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string | string[]): Promise<number> {
    const keys = Array.isArray(key) ? key : [key];
    let n = 0;
    for (const k of keys) n += this.map.delete(k) ? 1 : 0;
    return n;
  }
  async list(): Promise<Map<string, unknown>> {
    return new Map(this.map);
  }
  async getAlarm(): Promise<number | null> {
    return this.alarm;
  }
  async setAlarm(time: number): Promise<void> {
    this.alarm = time;
  }
  deleteAlarm(): Promise<void> {
    this.alarm = null;
    return Promise.resolve();
  }
}

function makeDo(now: () => number) {
  const storage = new MockStorage();
  const state = { storage } as unknown as import('@cloudflare/workers-types').DurableObjectState;
  const limiter = new RateLimiterDO(state, {}, now);
  return { storage, limiter };
}

test('DO limiter: allows up to max then denies within the same fixed window', async () => {
  const nowMs = 10_000_000;
  const { limiter } = makeDo(() => nowMs);
  for (let i = 0; i < 5; i++) {
    assert.equal(await limiter.limit('ip:1.2.3.4', 5, 60_000), true, `call ${i} allowed`);
  }
  assert.equal(await limiter.limit('ip:1.2.3.4', 5, 60_000), false, '6th denied by the DO');
  assert.equal(await limiter.limit('ip:1.2.3.4', 5, 60_000), false, '7th denied by the DO');
  // A different key is unaffected.
  assert.equal(await limiter.limit('ip:5.6.7.8', 5, 60_000), true);
});

test('DO limiter: new fixed window resets the counter', async () => {
  let nowMs = 20_000_000;
  const { limiter } = makeDo(() => nowMs);
  for (let i = 0; i < 3; i++) assert.equal(await limiter.limit('ip:1.1.1.1', 3, 60_000), true);
  assert.equal(await limiter.limit('ip:1.1.1.1', 3, 60_000), false);
  nowMs += 60_000; // window rollover
  assert.equal(await limiter.limit('ip:1.1.1.1', 3, 60_000), true, 'fresh window admits again');
});

test('DO limiter: deny emits a structured, parseable JSON record on the warn channel (CI-2)', async () => {
  const nowMs = 55_000_000;
  const { limiter } = makeDo(() => nowMs);
  const original = console.warn;
  const lines: string[] = [];
  console.warn = (...args: unknown[]) => {
    for (const a of args) lines.push(String(a));
  };
  try {
    assert.equal(await limiter.limit('ip:7.7.7.7', 1, 60_000), true);
    assert.equal(await limiter.limit('ip:7.7.7.7', 1, 60_000), false, 'second call denied');
  } finally {
    console.warn = original;
  }
  const line = lines.find((l) => l.includes('[rate-limit-do] deny'));
  assert.ok(line, 'deny record emitted with the audited [PREFIX]');
  // Allowed calls stay silent: exactly one deny record for one denied call.
  assert.equal(lines.filter((l) => l.includes('[rate-limit-do] deny')).length, 1);
  const payload = JSON.parse(line.slice(line.indexOf('{'))) as {
    key: string;
    count: number;
    max: number;
    windowMs: number;
  };
  assert.equal(payload.count, 1);
  assert.equal(payload.max, 1);
  assert.equal(payload.windowMs, 60_000);
  assert.ok(payload.key.startsWith('ip:7.7.7.7:'), 'key carries the windowed storage key');
});

test('DO limiter: fetch() surface returns success JSON and 400s bad params', async () => {
  const nowMs = 30_000_000;
  const { limiter } = makeDo(() => nowMs);
  const ok = await limiter.fetch(new Request('https://do/limit?key=k1&max=1&windowMs=60000'));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { success: true });
  const denied = await limiter.fetch(new Request('https://do/limit?key=k1&max=1&windowMs=60000'));
  assert.deepEqual(await denied.json(), { success: false });
  const bad = await limiter.fetch(new Request('https://do/limit?key=&max=1&windowMs=60000'));
  assert.equal(bad.status, 400);
  const wrongPath = await limiter.fetch(new Request('https://do/other'));
  assert.equal(wrongPath.status, 404);
});

test('DO limiter: alarm purge removes windows older than two windowMs', async () => {
  let nowMs = 40_000_000;
  const { limiter, storage } = makeDo(() => nowMs);
  await limiter.limit('ip:1.1.1.1', 5, 60_000);
  const firstAlarm = await storage.getAlarm();
  assert.ok(firstAlarm != null, 'purge alarm scheduled');
  nowMs += 60_000;
  await limiter.limit('ip:1.1.1.1', 5, 60_000); // second window key created
  nowMs += 121_000; // first window is now > 2 windows old
  await limiter.alarm();
  const keys = [...(await storage.list()).keys()];
  const staleGone = keys.every((k) => !k.includes(String(40_000_000_000 / 60_000 | 0)));
  assert.ok(staleGone, 'stale window counter purged, remaining: ' + keys.join(','));
  // The re-armed alarm exists for continued cleanup.
  assert.ok((await storage.getAlarm()) != null);
});

test('DO limiter: counters survive a simulated restart (storage is the same Map)', async () => {
  const nowMs = 50_000_000;
  const { storage, limiter } = makeDo(() => nowMs);
  await limiter.limit('ip:9.9.9.9', 1, 60_000);
  // A new DO instance over the same storage = cold start after eviction.
  const state = { storage } as unknown as import('@cloudflare/workers-types').DurableObjectState;
  const revived = new RateLimiterDO(state, {}, () => nowMs);
  assert.equal(await revived.limit('ip:9.9.9.9', 1, 60_000), false, 'counter persisted across restart');
});

// ---------------------------------------------------------------------------
// Middleware: the DO layer is authoritative and consulted FIRST.

function doEnv(verdicts: (boolean | null)[], calls: string[] = []): RateLimitDoNamespace {
  let i = 0;
  return {
    idFromName: (name: string) => ({ toString: () => `id:${name}` }),
    get: () => ({
      fetch: async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        const verdict = verdicts[i++] ?? true;
        if (verdict === null) return new Response('boom', { status: 500 });
        return Response.json({ success: verdict });
      },
    }),
  } as unknown as RateLimitDoNamespace;
}

test('middleware: DO deny returns 429 before the CF binding or in-memory layers', async () => {
  const limiter = createRateLimiter({
    bucket: 'do-deny',
    max: 100,
    windowMs: 60_000,
    doEnvKey: 'RATE_LIMIT_DO',
    bindingEnvKey: 'RATE_LIMITER_T',
  });
  const calls: string[] = [];
  const env = {
    RATE_LIMIT_DO: doEnv([false], calls),
    RATE_LIMITER_T: { limit: async () => ({ success: true }) },
  };
  const testApp = new (await import('hono')).Hono();
  testApp.use('*', limiter.middleware as never);
  testApp.get('/ping', (c) => c.json({ ok: true }));
  const res = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.20' } }, env as never);
  assert.equal(res.status, 429, 'DO deny short-circuits everything below');
  assert.ok(res.headers.get('Retry-After'));
  const body = (await res.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'RATE_LIMITED');
  assert.equal(calls.length, 1);
  assert.ok(calls[0]!.includes('do-deny%3A198.51.100.20') || calls[0]!.includes('do-deny:198.51.100.20'));
});

test('middleware: DO allow falls through and the in-memory window still enforces', async () => {
  const limiter = createRateLimiter({
    bucket: 'do-allow',
    max: 2,
    windowMs: 60_000,
    doEnvKey: 'RATE_LIMIT_DO',
  });
  const env = { RATE_LIMIT_DO: doEnv([true, true, true]) };
  const testApp = new (await import('hono')).Hono();
  testApp.use('*', limiter.middleware as never);
  testApp.get('/ping', (c) => c.json({ ok: true }));
  const ip = { headers: { 'CF-Connecting-IP': '198.51.100.21' } };
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 200);
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 200);
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 429, 'in-memory layer still active');
});

test('middleware: DO transport failure degrades to lower layers without failing requests', async () => {
  const limiter = createRateLimiter({
    bucket: 'do-err',
    max: 2,
    windowMs: 60_000,
    doEnvKey: 'RATE_LIMIT_DO',
    now: () => 60_000_000,
  });
  const env = { RATE_LIMIT_DO: doEnv([null, null, null]) };
  const testApp = new (await import('hono')).Hono();
  testApp.use('*', limiter.middleware as never);
  testApp.get('/ping', (c) => c.json({ ok: true }));
  const ip = { headers: { 'CF-Connecting-IP': '198.51.100.22' } };
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 200);
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 200);
  assert.equal((await testApp.request('/ping', ip, env as never)).status, 429, 'in-memory took over');
});

test('middleware: missing DO namespace (wrangler dev / tests) keeps in-memory behavior', async () => {
  const limiter = createRateLimiter({ bucket: 'no-do', max: 1, windowMs: 60_000, doEnvKey: 'RATE_LIMIT_DO', now: () => 70_000_000 });
  const testApp = new (await import('hono')).Hono();
  testApp.use('*', limiter.middleware as never);
  testApp.get('/ping', (c) => c.json({ ok: true }));
  const res1 = await testApp.request('/ping');
  assert.equal(res1.status, 200);
  const res2 = await testApp.request('/ping');
  assert.equal(res2.status, 429);
});
