import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import app from '../index.js';
import { adoptAbandonedSignUp } from './auth.js';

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

test('adoptAbandonedSignUp adopts a row that was never confirmed and never signed in', async () => {
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const fakeAdmin = {
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [{ id: 'u1', email: 'stale@example.com', email_confirmed_at: null, last_sign_in_at: null }],
          },
          error: null,
        }),
        updateUserById: async (id: string, patch: Record<string, unknown>) => {
          updates.push({ id, patch });
          return { data: {}, error: null };
        },
      },
    },
  } as unknown as SupabaseClient;

  const result = await adoptAbandonedSignUp(fakeAdmin, 'stale@example.com', 'Password123!', 'QA');
  assert.deepEqual(result, { adopted: true, userId: 'u1' });
  assert.equal(updates.length, 1);
  const update = updates[0];
  assert.ok(update);
  assert.equal(update.id, 'u1');
  assert.equal(update.patch.email_confirm, true);
  assert.equal(update.patch.password, 'Password123!');
});

test('adoptAbandonedSignUp leaves activated accounts alone (409 EMAIL_EXISTS)', async () => {
  const updates: unknown[] = [];
  const fakeAdmin = {
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [{ id: 'u2', email: 'live@example.com', email_confirmed_at: '2026-12-04T10:00:00Z' }],
          },
          error: null,
        }),
        updateUserById: async (id: string, patch: Record<string, unknown>) => {
          updates.push({ id, patch });
          return { data: {}, error: null };
        },
      },
    },
  } as unknown as SupabaseClient;

  const result = await adoptAbandonedSignUp(fakeAdmin, 'live@example.com', 'Password123!', 'QA');
  assert.deepEqual(result, { adopted: false, userId: 'u2' });
  assert.equal(updates.length, 0);
});

test('adoptAbandonedSignUp reports no match without inventing one', async () => {
  const fakeAdmin = {
    auth: { admin: { listUsers: async () => ({ data: { users: [] }, error: null }) } },
  } as unknown as SupabaseClient;

  const result = await adoptAbandonedSignUp(fakeAdmin, 'ghost@example.com', 'Password123!', 'QA');
  assert.deepEqual(result, { adopted: false, userId: null });
});
