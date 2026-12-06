import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

test('GET /api/v1/me rejects unauthenticated caller with 401', async () => {
  const res = await app.request('/api/v1/me', {}, TEST_ENV);
  assert.equal(res.status, 401);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('POST /api/v1/ai/platform validates payload schema', async () => {
  const res = await app.request(
    '/api/v1/ai/platform',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('Storefront chat endpoints enforce authentication', async () => {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const getRes = await app.request(`/api/v1/stores/${storeId}/chat`, {}, TEST_ENV);
  assert.equal(getRes.status, 401);

  const postRes = await app.request(
    `/api/v1/stores/${storeId}/chat/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Do you ship worldwide?' }),
    },
    TEST_ENV
  );
  assert.equal(postRes.status, 401);
});

test('Seller studio & Seller AI endpoints enforce authentication', async () => {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const listRes = await app.request('/api/v1/seller/stores', {}, TEST_ENV);
  assert.equal(listRes.status, 401);

  const overviewRes = await app.request(`/api/v1/seller/stores/${storeId}/overview`, {}, TEST_ENV);
  assert.equal(overviewRes.status, 401);

  const createRes = await app.request(
    '/api/v1/stores',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Store', categoryId: 'fashion-apparel', subcategoryId: 'clothing-store' }),
    },
    TEST_ENV
  );
  assert.equal(createRes.status, 401);

  const astRes = await app.request(
    `/api/v1/seller/stores/${storeId}/website`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
    TEST_ENV
  );
  assert.equal(astRes.status, 401);

  const aiRes = await app.request(
    `/api/v1/seller/stores/${storeId}/ai`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Change primary color to navy' }),
    },
    TEST_ENV
  );
  assert.equal(aiRes.status, 401);
});

test('Super-admin read and mutation endpoints enforce authentication', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const overviewRes = await app.request('/api/v1/admin/overview', {}, TEST_ENV);
  assert.equal(overviewRes.status, 401);

  const storePatchRes = await app.request(
    `/api/v1/admin/stores/${id}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    },
    TEST_ENV
  );
  assert.equal(storePatchRes.status, 401);

  const prodPatchRes = await app.request(
    `/api/v1/admin/products/${id}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    },
    TEST_ENV
  );
  assert.equal(prodPatchRes.status, 401);

  const modPatchRes = await app.request(
    `/api/v1/admin/moderation/review/${id}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'removed' }),
    },
    TEST_ENV
  );
  assert.equal(modPatchRes.status, 401);
});

test('Authenticated buyer endpoints enforce 401 when no token', async () => {
  const mergeRes = await app.request(
    '/api/v1/cart/merge',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestToken: 'guest-token-123456' }),
    },
    TEST_ENV
  );
  assert.equal(mergeRes.status, 401);

  const ordersRes = await app.request('/api/v1/orders', {}, TEST_ENV);
  assert.equal(ordersRes.status, 401);
});

test('POST /api/v1/analytics/track validates eventType enum', async () => {
  const res = await app.request(
    '/api/v1/analytics/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'invalid_event' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
});

test('POST /api/v1/analytics/events rejects non-UUID storeId and productId cleanly', async () => {
  const badStoreRes = await app.request(
    '/api/v1/analytics/events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: 'not-a-uuid', eventType: 'page_view' }),
    },
    TEST_ENV
  );
  assert.equal(badStoreRes.status, 400);

  const badProductRes = await app.request(
    '/api/v1/analytics/events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: '11111111-1111-4111-8111-111111111111',
        productId: 'bad-prod',
        eventType: 'product_view',
      }),
    },
    TEST_ENV
  );
  assert.equal(badProductRes.status, 400);
});
