import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// SEC-21 + SEC-22 (2026-12-22, maintainer): the AUTHENTICATED write class was the
// last endpoint family without a rate-limit brake.
//
// The SEC sweep (SEC-10..20) braked every PUBLIC write surface (auth-signup 8,
// ai 20, store-chat 30, chat-view 60, leads 10, analytics-track 120,
// discount-validate 20, cart-write 60 — all /min/IP), but engagement.ts kept
// NINE requireAuth write endpoints with no limiter at all, and POST /checkout
// created a REAL confirmed order (stock reservation + seller notification)
// per distinct idempotency key at line speed.
//
// Buckets: engagement-write 30/min/IP (no client polls any engagement write;
// wishlist hydration is GET-only and capped at 24/batch; reviews/QnA are
// 1-2 per session), checkout 6/min/IP (a real shopper retries at most a
// couple of times per minute; the idempotency-key replay makes retries safe).
//
// Pattern mirrors sec19-public-write-brakes.test.ts: app.request +
// X-Forwarded-For (the in-memory limiter keys on clientIp, rate-limit.ts:71-77
// — production precedence is CF-Connecting-IP, XFF is the test/dev fallback),
// burst past the cap, expect 429 with Retry-After. Identity-before-limiter is
// pinned by EXACT counting: 401s consume zero budget, so the authed flood
// trips on its own cap, not earlier.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const USER_ID = '22222222-3333-4211-8111-222222222222';
const AUTH_TOKEN = 'qa-bearer-sec21-22-token';
const AUTH_USER = { id: USER_ID, email: 'qa-sec21@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: USER_ID,
  email: 'qa-sec21@example.com',
  role: 'customer',
  full_name: 'QA SEC21',
  avatar_url: null,
};

const PRODUCT_ID = '77777777-2100-4000-8000-000000000001';
const STORE_ID = '77777777-2100-4000-8000-000000000002';
const REVIEW_ROW = {
  id: '77777777-2100-4000-8000-000000000003',
  product_id: PRODUCT_ID,
  store_id: STORE_ID,
  user_id: USER_ID,
  rating: 5,
  title: '',
  body: 'sec21 brake probe',
  verified_purchase: false,
  status: 'published',
};

const AUTH_HEADERS = {
  Authorization: `Bearer ${AUTH_TOKEN}`,
  'Content-Type': 'application/json',
};

/** Shared auth+review mocks for the engagement POST /products/:id/reviews path. */
function engagementFetchMock(): FetchLike {
  return (async (input: unknown, init?: { method?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? 'GET';
    if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (url.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (url.includes('/rest/v1/products') && method === 'GET') {
      return jsonResponse([
        { id: PRODUCT_ID, store_id: STORE_ID, status: 'active', stores: [{ status: 'active' }] },
      ]);
    }
    if (url.includes('/rest/v1/product_reviews') && method === 'POST') {
      return jsonResponse([REVIEW_ROW], 201);
    }
    if (url.includes('/rest/v1/order_items')) return jsonResponse([]);
    return jsonResponse([], 404);
  }) as FetchLike;
}

function reviewBody(i: number): string {
  return JSON.stringify({ rating: 5, title: 'brake probe', body: `sec21 probe body ${i}` });
}

test('SEC-21: engagement review writes are rate-limited per IP (30/min engagement-write brake)', async (t) => {
  t.mock.method(globalThis, 'fetch', engagementFetchMock());

  const ip = '203.0.113.71'; // unique to this test so the shared limiter store stays isolated
  let saw429 = false;
  let retryAfter = '';
  let created = 0;
  for (let i = 0; i < 40; i++) {
    const res = await app.request(
      `/api/v1/products/${PRODUCT_ID}/reviews`,
      { method: 'POST', headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip }, body: reviewBody(i) },
      TEST_ENV
    );
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
    assert.equal(res.status, 201, `request ${i} must reach the handler until the cap (got ${res.status})`);
    created++;
  }
  assert.equal(created, 30, 'exactly the first 30 requests may pass the brake');
  assert.ok(saw429, 'expected a 429 once the 30/min engagement-write burst is exceeded');
  assert.notEqual(retryAfter, '', '429 must carry a Retry-After header');
});

test('SEC-21: requireAuth runs BEFORE the limiter (401s never consume engagement budget)', async (t) => {
  t.mock.method(globalThis, 'fetch', engagementFetchMock());

  const ip = '203.0.113.72'; // unique to this test
  // 30 unauthenticated attempts: 401 from requireAuth, zero budget consumed.
  for (let i = 0; i < 30; i++) {
    const res = await app.request(
      `/api/v1/products/${PRODUCT_ID}/reviews`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: reviewBody(i) },
      TEST_ENV
    );
    assert.equal(res.status, 401, `unauthenticated request ${i} must 401, never 429`);
  }
  // The FIRST authenticated request after those 401s must still pass: if any
  // 401 had consumed budget, this would be request #31 and would 429.
  for (let i = 0; i < 30; i++) {
    const res = await app.request(
      `/api/v1/products/${PRODUCT_ID}/reviews`,
      { method: 'POST', headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip }, body: reviewBody(i) },
      TEST_ENV
    );
    assert.equal(res.status, 201, `authenticated request ${i} must pass while under its own cap`);
  }
  const res31 = await app.request(
    `/api/v1/products/${PRODUCT_ID}/reviews`,
    { method: 'POST', headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip }, body: reviewBody(30) },
    TEST_ENV
  );
  assert.equal(res31.status, 429, 'the 31st AUTHENTICATED request trips — not the 30th overall');
});

test('SEC-22: checkout attempts are rate-limited per IP (6/min checkout brake)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (url.includes('/rest/v1/orders')) return jsonResponse([]); // no idempotency replay
      if (url.includes('/rest/v1/carts')) return jsonResponse([]); // no active cart -> handler 400s cheaply
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.73'; // unique to this test
  let saw429 = false;
  let retryAfter = '';
  let reachedHandler = 0;
  for (let i = 0; i < 10; i++) {
    const res = await app.request(
      '/api/v1/checkout',
      {
        method: 'POST',
        headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip },
        body: JSON.stringify({ idempotencyKey: `sec22-key-${String(i).padStart(4, '0')}` }),
      },
      TEST_ENV
    );
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
    // Under the cap the limiter must PASS THROUGH to the handler — the cheap
    // 400 EMPTY_CART proves the attempt reached checkout logic (the brake
    // counts attempts, not outcomes; 409/400/201 all consumed one unit).
    assert.equal(res.status, 400, `request ${i} must reach the handler until the cap (got ${res.status})`);
    reachedHandler++;
  }
  assert.equal(reachedHandler, 6, 'exactly the first 6 checkout attempts may reach the handler');
  assert.ok(saw429, 'expected a 429 once the 6/min checkout burst is exceeded');
  assert.notEqual(retryAfter, '', '429 must carry a Retry-After header');
});

test('SEC-22: requireAuth runs BEFORE the limiter (401s never consume checkout budget)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (url.includes('/rest/v1/orders')) return jsonResponse([]);
      if (url.includes('/rest/v1/carts')) return jsonResponse([]);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.74'; // unique to this test
  for (let i = 0; i < 6; i++) {
    const res = await app.request(
      '/api/v1/checkout',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify({ idempotencyKey: `sec22-anon-${String(i).padStart(4, '0')}` }),
      },
      TEST_ENV
    );
    assert.equal(res.status, 401, `unauthenticated checkout ${i} must 401, never 429`);
  }
  // All 6 budget units must still be intact for authenticated attempts.
  for (let i = 0; i < 6; i++) {
    const res = await app.request(
      '/api/v1/checkout',
      {
        method: 'POST',
        headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip },
        body: JSON.stringify({ idempotencyKey: `sec22-auth-${String(i).padStart(4, '0')}` }),
      },
      TEST_ENV
    );
    assert.equal(res.status, 400, `authenticated attempt ${i} must reach the handler under its own cap`);
  }
  const res7 = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: { ...AUTH_HEADERS, 'X-Forwarded-For': ip },
      body: JSON.stringify({ idempotencyKey: 'sec22-auth-0006' }),
    },
    TEST_ENV
  );
  assert.equal(res7.status, 429, 'the 7th AUTHENTICATED attempt trips — not the 6th overall');
});
