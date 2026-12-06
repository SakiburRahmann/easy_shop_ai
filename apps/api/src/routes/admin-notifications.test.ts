import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

test('GET /api/v1/admin/users and PATCH /api/v1/admin/users/:userId require authentication', async () => {
  const listRes = await app.request('/api/v1/admin/users', {}, TEST_ENV);
  assert.equal(listRes.status, 401);

  const patchRes = await app.request(
    '/api/v1/admin/users/11111111-1111-4111-8111-111111111111',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'seller' }),
    },
    TEST_ENV
  );
  assert.equal(patchRes.status, 401);
});

test('Notification read and read-all endpoints require authentication', async () => {
  const readAllRes = await app.request('/api/v1/notifications/read-all', { method: 'POST' }, TEST_ENV);
  assert.equal(readAllRes.status, 401);

  const readOneRes = await app.request(
    '/api/v1/notifications/11111111-1111-4111-8111-111111111111/read',
    { method: 'POST' },
    TEST_ENV
  );
  assert.equal(readOneRes.status, 401);
});
