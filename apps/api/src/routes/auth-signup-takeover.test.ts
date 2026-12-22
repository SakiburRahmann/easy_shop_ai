import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

/**
 * SEC-18 regression battery: the duplicate-email branch of POST /auth/sign-up
 * must NEVER write credentials for an existing account. Recovery for the
 * stuck-confirmation cohort is mailbox-proof only (GoTrue /auth/v1/resend
 * re-sends the signup confirmation email to the address ON FILE); no token,
 * link or OTP may ever reach the caller.
 */

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

const STUCK_USER_ID = '9e1e1111-1111-4111-8111-111111111142';
const STUCK_EMAIL = 'stuck@example.com';
const SECRET_ACTION_LINK = 'https://example.supabase.co/auth/v1/verify?token=TOP-SECRET-LINK-TOKEN&type=signup';
const SECRET_OTP = '654321';

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

interface CapturedCall {
  method: string;
  url: string;
  body: string | null;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const postSignUp = (body: unknown) =>
  app.request(
    '/api/v1/auth/sign-up',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    TEST_ENV
  );

/**
 * Fetch mock covering the GoTrue admin + PostgREST calls the duplicate-email
 * branch makes. Records every call so the tests can assert that
 * updateUserById (PUT /auth/v1/admin/users/:id) is never fired.
 */
function mockDuplicateEmailBackend(
  t: TestContext,
  existingUser: Record<string, unknown> | null
) {
  const calls: CapturedCall[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String((init as { method?: string })?.method ?? 'GET');
      const rawBody = (init as { body?: string })?.body ?? null;
      calls.push({ method, url, body: rawBody });

      if (url.includes('/auth/v1/admin/users') && method === 'POST' && !url.includes('generate_link')) {
        return jsonResponse(
          { code: 422, error_code: 'email_exists', msg: 'User already registered' },
          422
        );
      }
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse(existingUser ? [{ id: existingUser.id }] : [], 200);
      }
      if (url.includes('/auth/v1/admin/users/') && method === 'GET' && existingUser) {
        return jsonResponse(existingUser, 200);
      }
      if (url.includes('/auth/v1/resend') && method === 'POST') {
        return jsonResponse({ message_sent: true }, 200);
      }
      if (url.includes('/auth/v1/admin/users') && method === 'GET') {
        // listUsers fallback — empty to prove the profiles fast-path answered.
        return jsonResponse({ users: [], aud: '' }, 200);
      }
      return jsonResponse({ msg: 'unexpected endpoint in test: ' + url }, 500);
    }) as FetchLike
  );
  return calls;
}

test('duplicate email + stuck account: 409 constant, confirmation resent, NO credential write, no link leak', async (t) => {
  const calls = mockDuplicateEmailBackend(t, {
    id: STUCK_USER_ID,
    email: STUCK_EMAIL,
    email_confirmed_at: null,
    last_sign_in_at: null,
    user_metadata: { full_name: 'Stuck Owner' },
  });

  const res = await postSignUp({
    email: STUCK_EMAIL,
    password: 'Attacker-Chosen-9x',
    fullName: 'Attacker',
  });
  assert.equal(res.status, 409, 'the takeover response (201 recovered) must be gone');
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'EMAIL_EXISTS');
  assert.ok(!('recovered' in body), 'no recovered flag');
  assert.ok(!('user' in body), 'no user object returned');

  const text = JSON.stringify(body);
  assert.ok(!text.includes(SECRET_ACTION_LINK), 'action link never leaks');
  assert.ok(!text.includes(SECRET_OTP), 'email OTP never leaks');
  assert.ok(!text.includes('action_link'), 'no link structure echoed');

  // The takeover primitive is dead: no credential write for the existing user.
  const writes = calls.filter(
    (call) =>
      call.method === 'PUT' ||
      (call.method === 'DELETE' && call.url.includes('/auth/v1/admin/users'))
  );
  assert.deepEqual(writes, [], 'updateUserById / any admin credential write must never fire');

  // Mailbox-proof path: exactly one signup-confirmation resend to the address on file.
  const resends = calls.filter((call) => call.url.includes('/auth/v1/resend'));
  assert.equal(resends.length, 1, 'exactly one /auth/v1/resend for the stuck cohort');
  const resend = resends.at(0);
  assert.ok(resend, 'resend call recorded');
  assert.equal(resend.method, 'POST');
  const resendPayload = JSON.parse(resend.body ?? '{}') as { type?: string; email?: string };
  assert.equal(resendPayload.type, 'signup');
  assert.equal(resendPayload.email, STUCK_EMAIL);

  // Legacy admin generate_link must not be used (it carries a password field).
  assert.equal(
    calls.filter((call) => call.url.includes('/auth/v1/admin/generate_link')).length,
    0,
    'admin generateLink (password-carrying) must never be used'
  );
});

test('duplicate email + confirmed account: constant 409, no resend, no write', async (t) => {
  const calls = mockDuplicateEmailBackend(t, {
    id: STUCK_USER_ID,
    email: STUCK_EMAIL,
    email_confirmed_at: '2026-12-05T00:00:00Z',
    last_sign_in_at: null,
    user_metadata: {},
  });

  const res = await postSignUp({
    email: STUCK_EMAIL,
    password: 'Attacker-Chosen-9x',
    fullName: 'Attacker',
  });
  assert.equal(res.status, 409);
  const body = (await res.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'EMAIL_EXISTS');

  assert.equal(
    calls.filter((call) => call.url.includes('/auth/v1/resend')).length,
    0,
    'confirmed accounts get no resend'
  );
  assert.deepEqual(
    calls.filter((call) => call.method === 'PUT'),
    [],
    'no credential write for confirmed accounts either'
  );
});
