import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import {
  canRecoverUnconfirmedUser,
  isDuplicateEmailErrorMessage,
  mapAdminCreateUserError,
} from '../lib/auth-signup.js';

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

test('POST /api/v1/auth/sign-up rejects malformed email with clear message', async () => {
  const res = await post({ email: 'not-an-email', password: 'Password123!', fullName: 'QA' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.match(body.error.message, /valid email/i);
});

test('POST /api/v1/auth/sign-up rejects short passwords with exact guidance', async () => {
  const res = await post({ email: 'qa@example.com', password: 'short', fullName: 'QA' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.match(body.error.message, /8 characters/i);
});

test('POST /api/v1/auth/sign-up rejects missing full name', async () => {
  const res = await post({ email: 'qa@example.com', password: 'Password123!' });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/v1/auth/sign-up accepts a well-formed payload (auth is not gated)', async () => {
  const res = await post({ email: 'qa@example.com', password: 'Password123!', fullName: 'QA' });
  assert.equal(res.status, 502);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'SIGNUP_FAILED');
});

test('canRecoverUnconfirmedUser only unlocks unconfirmed never-logged-in accounts', () => {
  assert.equal(
    canRecoverUnconfirmedUser({ id: 'u1', email: 'a@b.com', email_confirmed_at: null, last_sign_in_at: null }),
    true
  );
  assert.equal(
    canRecoverUnconfirmedUser({
      id: 'u2',
      email: 'a@b.com',
      email_confirmed_at: '2026-12-05T00:00:00Z',
      last_sign_in_at: null,
    }),
    false
  );
  assert.equal(
    canRecoverUnconfirmedUser({
      id: 'u3',
      email: 'a@b.com',
      email_confirmed_at: null,
      last_sign_in_at: '2026-12-05T00:00:00Z',
    }),
    false
  );
});

test('mapAdminCreateUserError classifies duplicate, invalid email, and rate limits cleanly', () => {
  assert.equal(isDuplicateEmailErrorMessage('A user with this email address has already been registered'), true);
  assert.equal(mapAdminCreateUserError('User already registered').status, 409);
  assert.equal(mapAdminCreateUserError('email_address_invalid').status, 400);
  assert.equal(mapAdminCreateUserError('rate limit exceeded').status, 429);
});
