import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

const post = (body: unknown) =>
  app.request(
    '/api/v1/auth/sign-up',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    TEST_ENV
  );

test('POST /api/v1/auth/sign-up validates required fields', async () => {
  const res = await post({});
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/v1/auth/sign-up rejects malformed email', async () => {
  const res = await post({ email: 'not-an-email', password: 'Password123!', fullName: 'QA' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/v1/auth/sign-up rejects short passwords', async () => {
  const res = await post({ email: 'qa@example.com', password: 'short', fullName: 'QA' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/v1/auth/sign-up rejects missing full name', async () => {
  const res = await post({ email: 'qa@example.com', password: 'Password123!' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/v1/auth/sign-up accepts a well-formed payload (auth is not gated)', async () => {
  // example.supabase.co is unreachable from CI, so supabase-js surfaces a
  // fetch error which the route maps to 502 SIGNUP_FAILED. The important
  // assertion: the endpoint is public (no 401) and returns our error envelope.
  const res = await post({ email: 'qa@example.com', password: 'Password123!', fullName: 'QA' });
  assert.equal(res.status, 502);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'SIGNUP_FAILED');
});
