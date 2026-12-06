import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { withEdgeCache } from './edge-cache.js';
import type { AppEnv } from './types.js';

/**
 * Minimal in-memory Cache API mock installed on globalThis so the helper
 * believes it runs inside a Worker.
 */
function installFakeCache() {
  const store = new Map<string, { status: number; body: string; headers: Record<string, string> }>();
  const cache = {
    match: async (request: Request) => {
      const hit = store.get(request.url);
      if (!hit) return undefined;
      return new Response(hit.body, { status: hit.status, headers: hit.headers });
    },
    put: async (request: Request, response: Response) => {
      store.set(request.url, {
        status: response.status,
        body: await response.clone().text(),
        headers: Object.fromEntries(response.headers.entries()),
      });
    },
  };
  (globalThis as { caches?: unknown }).caches = { default: cache };
  return { store, cache };
}

function makeApp() {
  const app = new Hono<AppEnv>();
  let calls = 0;
  app.get('/cached', (c) =>
    withEdgeCache(c, async () => {
      calls += 1;
      return c.json({ ok: true, calls });
    })
  );
  app.get('/boom', (c) =>
    withEdgeCache(c, async () => {
      calls += 1;
      return c.json({ ok: false }, 500);
    })
  );
  return { app, counter: () => calls };
}

test('withEdgeCache stores 200 responses and serves HIT on repeat calls', async () => {
  const { store } = installFakeCache();
  const { app, counter } = makeApp();

  const first = await app.request('/cached');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('X-Edge-Cache'), 'MISS');
  assert.equal(counter(), 1);

  const second = await app.request('/cached');
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('X-Edge-Cache'), 'HIT');
  assert.equal(counter(), 1, 'handler must not run again on cache hit');
  assert.equal(store.size, 1, 'exactly one cache entry');
});

test('withEdgeCache keys on the full URL (different query = different entry)', async () => {
  installFakeCache();
  const { app, counter } = makeApp();
  await app.request('/cached?page=1');
  await app.request('/cached?page=2');
  assert.equal(counter(), 2, 'different URLs bypass each other');
});

test('withEdgeCache never caches error responses and skips authed requests', async () => {
  const { store } = installFakeCache();
  const { app, counter } = makeApp();

  const bad = await app.request('/boom');
  assert.equal(bad.status, 500);
  assert.equal(store.size, 0, '500 responses must not be cached');

  const authed = await app.request('/cached', {
    headers: { Authorization: 'Bearer token' },
  });
  assert.equal(authed.headers.get('X-Edge-Cache'), null, 'authed requests bypass cache');
  assert.equal(store.size, 0, 'authed responses must not be cached');
  assert.equal(counter(), 2);
});

test('withEdgeCache falls back to the handler when the Cache API is absent', async () => {
  delete (globalThis as { caches?: unknown }).caches;
  const { app, counter } = makeApp();
  const res = await app.request('/cached');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('X-Edge-Cache'), null);
  assert.equal(counter(), 1);
});
