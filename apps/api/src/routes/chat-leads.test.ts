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

test('guests can chat with Store AI but human handoff requires sign-in (owner 2026-12-07 02:19)', async () => {
  const env = TEST_ENV;
  const guestToken = 'guest_11111111-1111-4111-8111-111111111101';
  const base = '/api/v1/stores/11111111-1111-4111-8111-111111111101/chat/messages';
  const headers = { 'Content-Type': 'application/json', 'X-Guest-Token': guestToken };

  // AI chat with a guest identity passes the identity layer (proceeds to the
  // store lookup — the failure mode beyond this point is the DB stub env, not
  // the identity gate).
  const aiRes = await app.request(base, { method: 'POST', headers, body: JSON.stringify({ content: 'Do you ship to Europe?' }) }, env);
  assert.notEqual(aiRes.status, 401, 'guest AI chat must not be blocked by the identity gate');

  // Human handoff as a GUEST must be rejected BEFORE any DB work.
  const humanRes = await app.request(
    base,
    { method: 'POST', headers, body: JSON.stringify({ content: 'Talk to the owner', requestHuman: true }) },
    env
  );
  assert.equal(humanRes.status, 401);
  const body = (await humanRes.json()) as { error: { code: string; message: string } };
  assert.equal(body.error.code, 'CHAT_HUMAN_LOGIN_REQUIRED');

  // Free-text human requests ("talk to a human") are caught by the same gate.
  const humanTextRes = await app.request(
    base,
    { method: 'POST', headers, body: JSON.stringify({ content: 'I want to speak to a human representative' }) },
    env
  );
  assert.equal(humanTextRes.status, 401);
  const body2 = (await humanTextRes.json()) as { error: { code: string } };
  assert.equal(body2.error.code, 'CHAT_HUMAN_LOGIN_REQUIRED');
});

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('POST /api/v1/analytics/track admits contact_click with its channel metadata (mobile sink parity with /analytics/events)', async (t) => {
  let storedRow: unknown = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/stores')) {
        return jsonResponse([{ id: 'cccccccc-3333-4111-8111-111111111111' }]);
      }
      if (url.includes('/rest/v1/store_analytics_events')) {
        const parsed = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        storedRow = Array.isArray(parsed) ? (parsed[0] ?? {}) : parsed;
        return jsonResponse([], 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  // A WhatsApp tap from the native storefront rides as contact_click + typed
  // channel — never a chat_start masquerade, never a 400 from the mobile sink.
  const res = await app.request(
    '/api/v1/analytics/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: 'cccccccc-3333-4111-8111-111111111111',
        sessionId: 'sess-mobile-contact',
        eventType: 'contact_click',
        path: '/store/atelier-kuro',
        metadata: { channel: 'whatsapp' },
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 201);
  const row = storedRow as { event_type?: unknown; metadata?: Record<string, unknown> } | null;
  assert.ok(row, 'insert row must have been captured');
  assert.equal(row!.event_type, 'contact_click');
  assert.deepEqual(row!.metadata, { channel: 'whatsapp' });

  // The enum stays explicit: unknown event types are still rejected (400),
  // so the 2025 extension cannot be abused as a free-form sink.
  const bad = await app.request(
    '/api/v1/analytics/track',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: 'cccccccc-3333-4111-8111-111111111111',
        sessionId: 'sess-mobile-contact',
        eventType: 'chat_masquerade',
      }),
    },
    TEST_ENV
  );
  assert.equal(bad.status, 400);
});
