import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import app from '../index.js';
import { createRateLimiter } from './rate-limit.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

function harness(limiterMiddleware: (c: never, n: () => Promise<void>) => Promise<unknown>) {
  const testApp = new Hono();
  testApp.use('*', limiterMiddleware as never);
  testApp.get('/ping', (c) => c.json({ ok: true }));
  return testApp;
}

test('rate limiter allows up to max then returns 429 with Retry-After', async () => {
  let nowMs = 1_000_000;
  const limiter = createRateLimiter({ bucket: 't1', max: 3, windowMs: 60_000, now: () => nowMs });
  const testApp = harness(limiter.middleware);

  for (let i = 0; i < 3; i++) {
    const res = await testApp.request('/ping');
    assert.equal(res.status, 200, `call ${i} should pass through the limiter`);
  }
  nowMs += 1_000;
  const blocked = await testApp.request('/ping');
  assert.equal(blocked.status, 429);
  const body = (await blocked.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'RATE_LIMITED');
  assert.ok(blocked.headers.get('Retry-After'));
});

test('rate limiter window slides: entries expire and access resumes', async () => {
  let nowMs = 2_000_000;
  const limiter = createRateLimiter({ bucket: 't2', max: 2, windowMs: 10_000, now: () => nowMs });
  const testApp = harness(limiter.middleware);

  assert.equal((await testApp.request('/ping')).status, 200);
  assert.equal((await testApp.request('/ping')).status, 200);
  assert.equal((await testApp.request('/ping')).status, 429);

  nowMs += 10_001; // all entries aged out
  assert.equal((await testApp.request('/ping')).status, 200);
});

test('rate limiter is per-client IP (CF-Connecting-IP)', async () => {
  const nowMs = 3_000_000;
  const limiter = createRateLimiter({ bucket: 't3', max: 1, windowMs: 60_000, now: () => nowMs });
  const testApp = harness(limiter.middleware);

  await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '1.1.1.1' } });
  assert.equal((await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '1.1.1.1' } })).status, 429);
  assert.equal((await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '2.2.2.2' } })).status, 200);
});

test('OPTIONS preflights are never counted', async () => {
  const nowMs = 4_000_000;
  const limiter = createRateLimiter({ bucket: 't4', max: 1, windowMs: 60_000, now: () => nowMs });
  const testApp = harness(limiter.middleware);
  testApp.options('/ping', (c) => c.json({ ok: true }));
  await testApp.request('/ping', { method: 'OPTIONS' });
  assert.equal(limiter.store.size, 0);
});

test('the wired public endpoints enforce their buckets (app-level)', async () => {
  // /api/v1/auth/sign-up with max 8: the first 8 calls get past the limiter
  // (they 502 on the unreachable fake Supabase), the 9th is rate-limited.
  const post = () =>
    app.request(
      '/api/v1/auth/sign-up',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.77' },
        body: JSON.stringify({ email: 'qa@example.com', password: 'Password123!', fullName: 'QA' }),
      },
      TEST_ENV as never
    );

  for (let i = 0; i < 8; i++) {
    const res = await post();
    assert.equal(res.status, 502, `call ${i} should reach the handler (502 on fake supabase)`);
  }
  const blocked = await post();
  assert.equal(blocked.status, 429);
  const body = (await blocked.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'RATE_LIMITED');
});

// ---------------------------------------------------------------------------
// Cloudflare Rate Limiting binding path (edge-wide counters) + fallbacks

function bindingEnv(verdicts: boolean[], calls: string[] = []): Record<string, unknown> {
  return {
    ...TEST_ENV,
    RATE_LIMITER_T: {
      limit: async (input: { key: string }) => {
        calls.push(input.key);
        const verdict = verdicts.shift();
        if (verdict === undefined) return { success: true };
        if (verdict === null) throw new Error('binding unavailable');
        return { success: verdict };
      },
    },
  };
}

test('binding success does NOT bypass the in-memory brake (both layers consulted)', async () => {
  // Production regression guard (2026-12-06): the ratelimit binding's simple
  // mode can return success:true indefinitely from some colos (Cloudflare
  // developer-platform#123). A binding allow verdict must never skip the
  // per-isolate sliding window — otherwise a silently-broken binding disables
  // rate limiting entirely, which is exactly what a 28x 201 live burst showed.
  const calls: string[] = [];
  const limiter = createRateLimiter({
    bucket: 'bind-ok',
    max: 2,
    windowMs: 60_000,
    bindingEnvKey: 'RATE_LIMITER_T',
  });
  const testApp = harness(limiter.middleware);
  const env = bindingEnv([true, true, true, true, true], calls); // binding always over-allows

  assert.equal((await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.9' } }, env as never)).status, 200);
  assert.equal((await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.9' } }, env as never)).status, 200);
  const blocked = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.9' } }, env as never);
  assert.equal(blocked.status, 429, 'in-memory window must still enforce when the binding over-allows');
  const body = (await blocked.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'RATE_LIMITED');
  assert.equal(limiter.store.size, 1, 'in-memory store records every binding-passed request');
  assert.ok(calls.length >= 3, 'binding consulted on every request');
  assert.ok(calls.every((k) => k.startsWith('bind-ok:198.51.100.9')));
});

test('binding failure returns 429 RATE_LIMITED with Retry-After even before in-memory capacity is reached', async () => {
  const limiter = createRateLimiter({
    bucket: 'bind-deny',
    max: 5,
    windowMs: 60_000,
    bindingEnvKey: 'RATE_LIMITER_T',
  });
  const testApp = harness(limiter.middleware);
  const env = bindingEnv([true, false]);

  const ok = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.10' } }, env as never);
  assert.equal(ok.status, 200);
  const blocked = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.10' } }, env as never);
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.get('Retry-After'));
  const body = (await blocked.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'RATE_LIMITED');
  assert.equal(limiter.store.size, 1, 'only the binding-passed request was recorded in-memory');
});

test('binding errors degrade to the in-memory limiter instead of failing requests', async () => {
  const nowMs = 5_000_000;
  const limiter = createRateLimiter({
    bucket: 'bind-err',
    max: 2,
    windowMs: 60_000,
    bindingEnvKey: 'RATE_LIMITER_T',
    now: () => nowMs,
  });
  const testApp = harness(limiter.middleware);
  // The mock binding throws for every call (verdict === null branch).
  const env = bindingEnv([null as unknown as boolean, null as unknown as boolean, null as unknown as boolean, null as unknown as boolean]);

  for (let i = 0; i < 2; i++) {
    const res = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.11' } }, env as never);
    assert.equal(res.status, 200, `fallback call ${i} should pass`);
  }
  const blocked = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '198.51.100.11' } }, env as never);
  assert.equal(blocked.status, 429, 'in-memory window enforces after binding errors');
  assert.equal(limiter.store.size, 1, 'fallback used the in-memory store');
});

test('leads-shaped limiter with a broken binding (always success:true) still 429s at max', async () => {
  // Production regression guard: the leads bucket declares RATE_LIMITER_LEADS
  // and production now always carries that binding. With the observed
  // Cloudflare bug shape (binding over-allows everything, developer-platform
  // #123), the 11th call from one IP must still 429 via the in-memory brake —
  // a working binding would deny earlier, a broken one never later. (max 10/min)
  const limiter = createRateLimiter({
    bucket: 'leads',
    max: 10,
    windowMs: 60_000,
    bindingEnvKey: 'RATE_LIMITER_LEADS',
  });
  const testApp = harness(limiter.middleware);
  const env = {
    ...TEST_ENV,
    RATE_LIMITER_LEADS: {
      limit: async () => ({ success: true }), // the #123 broken-binding shape
    },
  } as unknown as Record<string, unknown>;

  for (let i = 0; i < 10; i++) {
    const res = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '203.0.113.99' } }, env as never);
    assert.ok(res.status === 200, `call ${i} should pass (binding over-allows, in-memory has capacity)`);
  }
  const blocked = await testApp.request('/ping', { headers: { 'CF-Connecting-IP': '203.0.113.99' } }, env as never);
  assert.equal(blocked.status, 429, 'in-memory brake must fire at max even when the binding allows everything');
  const body = (await blocked.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'RATE_LIMITED');
});

test('missing binding (wrangler dev / tests) keeps pure in-memory behavior', async () => {
  const nowMs = 6_000_000;
  const limiter = createRateLimiter({ bucket: 'no-binding', max: 1, windowMs: 60_000, now: () => nowMs });
  const testApp = harness(limiter.middleware);

  const ok = await testApp.request('/ping');
  assert.equal(ok.status, 200);
  const blocked = await testApp.request('/ping');
  assert.equal(blocked.status, 429);
});

test('SEC-24: no X-RateLimit-Debug header on any response (write path included)', async () => {
  let nowMs = 4_000_000;
  const limiter = createRateLimiter({ bucket: 't4', max: 1, windowMs: 60_000, now: () => nowMs });
  const testApp = new Hono();
  testApp.use('*', limiter.middleware as never);
  testApp.post('/ping', (c) => c.json({ ok: true }));

  const ok = await testApp.request('/ping', { method: 'POST' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('X-RateLimit-Debug'), null, 'limiter internals must not leak on 2xx');

  nowMs += 1_000;
  const blocked = await testApp.request('/ping', { method: 'POST' });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('X-RateLimit-Debug'), null, 'limiter internals must not leak on 429');
});
