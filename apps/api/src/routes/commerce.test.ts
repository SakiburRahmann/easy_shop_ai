import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

test('GET /api/v1/health and /api/v1/taxonomy return ok envelopes', async () => {
  const healthRes = await app.request('/api/v1/health', {}, TEST_ENV);
  assert.equal(healthRes.status, 200);
  const hJson = (await healthRes.json()) as { ok: boolean };
  assert.equal(hJson.ok, true);

  const taxRes = await app.request('/api/v1/taxonomy', {}, TEST_ENV);
  assert.equal(taxRes.status, 200);
  const tJson = (await taxRes.json()) as { ok: boolean; data: unknown[] };
  assert.equal(tJson.ok, true);
  assert.equal(tJson.data.length, 13);
});

test('POST /api/v1/checkout requires authentication', async () => {
  const res = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idempotencyKey: 'idem-12345678', paymentMethod: 'cod' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});

test('GET /api/v1/products/compare enforces 2+ valid UUIDs', async () => {
  const res = await app.request('/api/v1/products/compare?ids=invalid', {}, TEST_ENV);
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'INVALID_COMPARE_IDS');
});

test('GET /api/v1/admin/overview requires super_admin authentication', async () => {
  const res = await app.request('/api/v1/admin/overview', {}, TEST_ENV);
  assert.equal(res.status, 401);
});
