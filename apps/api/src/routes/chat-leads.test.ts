import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import { isValidUuid } from '../lib/cart-checkout-policy.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

test('GET and POST store chat require authentication', async () => {
  const getRes = await app.request('/api/v1/stores/11111111-1111-4111-8111-111111111101/chat', {}, TEST_ENV);
  assert.equal(getRes.status, 401);

  const postRes = await app.request(
    '/api/v1/stores/11111111-1111-4111-8111-111111111101/chat/messages',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Hello' }),
    },
    TEST_ENV
  );
  assert.equal(postRes.status, 401);
});

test('POST /api/v1/analytics/track validates UUID storeId and productId before hitting Supabase', async () => {
  const badStoreRes = await app.request(
    '/api/v1/analytics/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: 'not-a-uuid', sessionId: 'sess-1234' }),
    },
    TEST_ENV
  );
  assert.equal(badStoreRes.status, 400);

  const badProductRes = await app.request(
    '/api/v1/analytics/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: '11111111-1111-4111-8111-111111111101',
        productId: 'not-a-uuid',
        sessionId: 'sess-1234',
      }),
    },
    TEST_ENV
  );
  assert.equal(badProductRes.status, 400);
});

test('POST /api/v1/stores/:slug/leads validates required fields with 400', async () => {
  const res = await app.request(
    '/api/v1/stores/atelier-kuro/leads',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', email: 'bad-email', message: '' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
});

test('seeded store UUIDs satisfy isValidUuid while malformed strings are rejected', () => {
  assert.equal(isValidUuid('11111111-1111-4111-8111-111111111101'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
});
