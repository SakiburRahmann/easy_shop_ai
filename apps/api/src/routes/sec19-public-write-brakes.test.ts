import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// SEC-19 + SEC-20 (2026-12-22, maintainer): unauthenticated write surfaces were the
// only public write endpoints WITHOUT a rate-limit brake.
//
// SEC-19 — GET /stores/:storeId/chat has a WRITE side effect: every new guest
// token inserts a chat_conversations row AND a welcome chat_messages row, and
// any visitor can mint valid tokens (guest_<uuid>, chat-identity.ts). The
// mobile guest transport POLLS this exact endpoint every 5s
// (GUEST_POLL_MS in apps/mobile/src/lib/chat-polling.ts = 12/min/chat), which
// is why the chat-view brake is 60/min/IP — 10x the heaviest legitimate
// cadence — instead of the tighter 30/min the POST route uses.
//
// SEC-20 — POST/PATCH/DELETE /cart/items* are anonymous-writable with a valid
// guest token; a rotating-token POST flood created a cart + cart_items row per
// call. Every comparable public write surface (leads 10/min, chat POST 30/min,
// discount-validate 20/min, analytics 120/min) already carried a brake.
//
// Pattern mirrors hardening.test.ts: app.request + X-Forwarded-For (the
// in-memory limiter keys on clientIp, rate-limit.ts:71-77 — production
// precedence is CF-Connecting-IP, XFF is the test/dev fallback), burst past
// the cap, expect 429 with Retry-After.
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

function emptyResponse(status = 204): Response {
  return new Response(null, { status });
}

const STORE_ID = 'dddddddd-1900-4000-8000-000000000001';
const CONV_ID = 'dddddddd-1900-4000-8000-000000000002';
const CART_ID = 'dddddddd-1900-4000-8000-000000000003';
const ITEM_ID = 'dddddddd-1900-4000-8000-000000000004';
const PRODUCT_ID = 'dddddddd-1900-4000-8000-000000000005';

function chatToken(i: number): string {
  // guest_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  return `guest_aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`;
}

function cartToken(i: number): string {
  return `guesttokensec20-${String(i).padStart(4, '0')}`;
}

const CONV_ROW = {
  id: CONV_ID,
  store_id: STORE_ID,
  customer_id: null,
  guest_token: chatToken(0),
  mode: 'ai',
  unread_by_seller: 0,
  unread_by_customer: 0,
  stores: { id: STORE_ID, name: 'Chat Store', slug: 'chat-store' },
};

const CART_PRODUCT_ROW = {
  id: PRODUCT_ID,
  store_id: STORE_ID,
  stock_qty: 10,
  track_inventory: true,
  fulfillment_type: 'physical',
  stores: { status: 'active' },
};

test('SEC-19: GET /stores/:storeId/chat is rate-limited per IP (60/min chat-view brake)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/rest/v1/stores')) {
        return jsonResponse([{ id: STORE_ID, name: 'Chat Store', slug: 'chat-store', status: 'active' }]);
      }
      if (url.includes('/rest/v1/chat_conversations')) {
        if (method === 'GET') return jsonResponse([]); // no conversation for a fresh token
        if (method === 'POST') return jsonResponse([CONV_ROW], 201); // implicit creation
        return emptyResponse(204); // unread_by_customer reset PATCH
      }
      if (url.includes('/rest/v1/chat_messages')) {
        if (method === 'POST') return emptyResponse(201); // welcome message insert
        return jsonResponse([]); // messages select
      }
      if (url.includes('/rest/v1/store_ai_configs')) return jsonResponse([]);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.61'; // unique to this test so the shared limiter store stays isolated
  let saw200 = false;
  let saw429 = false;
  let retryAfter = '';
  for (let i = 0; i < 70; i++) {
    const res = await app.request(
      `/api/v1/stores/${STORE_ID}/chat`,
      { headers: { 'X-Guest-Token': chatToken(i), 'X-Forwarded-For': ip } },
      TEST_ENV
    );
    if (res.status === 200) saw200 = true;
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
    assert.equal(res.status, 200, `request ${i} must succeed until the cap (got ${res.status})`);
  }
  assert.ok(saw200, 'requests under the cap must succeed — the brake must not break the happy path');
  assert.ok(saw429, 'expected a 429 once the 60/min chat-view burst is exceeded');
  assert.notEqual(retryAfter, '', '429 must carry a Retry-After header');
});

test('SEC-19: chat GET identity check runs BEFORE the limiter (401 never consumes budget)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/rest/v1/stores')) {
        return jsonResponse([{ id: STORE_ID, name: 'Chat Store', slug: 'chat-store', status: 'active' }]);
      }
      if (url.includes('/rest/v1/chat_conversations')) {
        if (method === 'GET') return jsonResponse([]);
        if (method === 'POST') return jsonResponse([CONV_ROW], 201);
        return emptyResponse(204);
      }
      if (url.includes('/rest/v1/chat_messages')) {
        if (method === 'POST') return emptyResponse(201);
        return jsonResponse([]);
      }
      if (url.includes('/rest/v1/store_ai_configs')) return jsonResponse([]);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.62';
  // No identity at all: chatIdentity 401s BEFORE the limiter runs.
  const anon = await app.request(
    `/api/v1/stores/${STORE_ID}/chat`,
    { headers: { 'X-Forwarded-For': ip } },
    TEST_ENV
  );
  assert.equal(anon.status, 401, 'missing identity must 401 before any limiter accounting');

  // The full 60-request budget must still be intact afterwards: exactly the
  // 61st request trips the brake. If the 401 had consumed budget, the 60th
  // would 429 instead.
  for (let i = 1; i <= 61; i++) {
    const res = await app.request(
      `/api/v1/stores/${STORE_ID}/chat`,
      { headers: { 'X-Guest-Token': chatToken(1000 + i), 'X-Forwarded-For': ip } },
      TEST_ENV
    );
    if (i <= 60) {
      assert.equal(res.status, 200, `request ${i}/60 must succeed — the 401 must not consume budget`);
    } else {
      assert.equal(res.status, 429, 'request 61 must trip the brake (proves exact budget intact)');
    }
  }
});

test('SEC-20: POST /cart/items is rate-limited per IP (60/min cart-write brake)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/rest/v1/products')) return jsonResponse([CART_PRODUCT_ROW]);
      if (url.includes('/rest/v1/cart_items')) {
        if (method === 'GET') return jsonResponse([]); // no existing lines
        if (method === 'POST') return emptyResponse(201); // line insert (no .select())
        return emptyResponse(204);
      }
      if (url.includes('/rest/v1/carts')) {
        if (method === 'GET') return jsonResponse([]); // no active cart for a fresh token
        return jsonResponse([{ id: CART_ID }], 201); // implicit cart creation
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.63';
  let saw429 = false;
  let retryAfter = '';
  for (let i = 0; i < 70; i++) {
    const res = await app.request(
      '/api/v1/cart/items',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': cartToken(i),
          'X-Forwarded-For': ip,
        },
        body: JSON.stringify({ productId: PRODUCT_ID, quantity: 1 }),
      },
      TEST_ENV
    );
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
    assert.equal(res.status, 201, `request ${i} must succeed until the cap (got ${res.status})`);
  }
  assert.ok(saw429, 'expected a 429 once the 60/min cart-write burst is exceeded');
  assert.notEqual(retryAfter, '', '429 must carry a Retry-After header');
});

test('SEC-20: PATCH and DELETE /cart/items/:itemId share the cart-write brake', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/rest/v1/cart_items')) {
        if (method === 'GET') {
          // joined line lookup (PATCH handler) + buildCartDTO re-read
          return jsonResponse(
            [
              {
                id: ITEM_ID,
                cart_id: CART_ID,
                store_id: STORE_ID,
                product_id: PRODUCT_ID,
                variant_id: null,
                quantity: 2,
                service_slot: null,
                products: { status: 'active', stock_qty: 10, track_inventory: true },
                product_variants: null,
                stores: { status: 'active' },
              },
            ],
            200
          );
        }
        if (method === 'PATCH') return emptyResponse(204);
        return emptyResponse(204);
      }
      if (url.includes('/rest/v1/carts')) {
        return jsonResponse([{ id: CART_ID }]); // findActiveCart hit
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const ip = '203.0.113.64';
  const headers = { 'X-Guest-Token': cartToken(9000), 'X-Forwarded-For': ip };

  let patch429 = false;
  for (let i = 0; i < 70; i++) {
    const res = await app.request(
      `/api/v1/cart/items/${ITEM_ID}`,
      {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: 3 }),
      },
      TEST_ENV
    );
    if (res.status === 429) {
      patch429 = true;
      break;
    }
    assert.equal(res.status, 200, `PATCH ${i} must succeed until the cap (got ${res.status})`);
  }
  assert.ok(patch429, 'PATCH must trip the 60/min cart-write brake');

  // The bucket is exhausted: an immediate DELETE on the same IP must 429 from
  // the limiter BEFORE reaching the handler (no DB access needed to prove the
  // DELETE route is wired to the same brake).
  const del = await app.request(
    `/api/v1/cart/items/${ITEM_ID}`,
    { method: 'DELETE', headers },
    TEST_ENV
  );
  assert.equal(del.status, 429, 'DELETE must share the cart-write brake');
  assert.notEqual(del.headers.get('Retry-After') ?? '', '', 'DELETE 429 must carry Retry-After');
});
