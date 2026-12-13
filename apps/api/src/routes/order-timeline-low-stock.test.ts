import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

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

const SELLER_ID = '22222222-3333-4111-8111-111111111111';
const AUTH_TOKEN = 'qa-bearer-seller-ops-token';
const AUTH_USER = { id: SELLER_ID, email: 'qa-seller@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: SELLER_ID,
  email: 'qa-seller@example.com',
  role: 'seller',
  full_name: 'QA Seller',
  avatar_url: null,
};

const STORE_ID = '55555555-0000-4000-8000-000000000001';
const STORE_ROW = { id: STORE_ID, owner_id: SELLER_ID, slug: 'qa-seller-store', name: 'QA Seller Store' };

function lowStockRow(i: number, stock: number) {
  return {
    id: `66666666-0000-4000-8000-00000000000${i}`,
    slug: `low-stock-${i}`,
    title: `Low Stock Item ${i}`,
    sku: `SKU-${i}`,
    stock_qty: stock,
    price_cents: 1999,
    images: ['https://cdn.example.test/img.jpg'],
    updated_at: `2026-12-06T0${i}:00:00Z`,
  };
}

test('GET /seller/stores/:storeId/low-stock rejects malformed store ids with 400', async (t) => {
  // auth must resolve (requireAuth) before assertStoreOwner validates the UUID
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/seller/stores/not-a-uuid/low-stock',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'INVALID_ID');
});

test('GET /seller/stores/:storeId/low-stock returns emptiest tracked products first (lean shape)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/stores')) return jsonResponse(STORE_ROW); // assertStoreOwner maybeSingle
      if (p.includes('/rest/v1/products')) {
        // supabase head-count query (Prefer: count=exact): body empty, count in Content-Range.
        // 9 total matches in the store while the row query returns 2 -> proves count != rows.length.
        if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '0-0/9' } });
        // emptiest first as the DB would order them
        return jsonResponse([lowStockRow(2, 0), lowStockRow(1, 3)]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/low-stock?threshold=5&limit=10`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      products: { id: string; stockQty: number; image: string | null; sku: string | null }[];
      meta: { threshold: number; count: number };
    };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.meta.threshold, 5);
  // exact whole-store count from the head query, NOT the 2 capped rows
  assert.equal(json.data.meta.count, 9);
  assert.equal(json.data.products.length, 2);
  assert.deepEqual(
    json.data.products.map((p) => p.stockQty),
    [0, 3]
  );
  const first = json.data.products[0]!;
  assert.equal(first.sku, 'SKU-2');
  assert.equal(first.image, 'https://cdn.example.test/img.jpg');
  assert.ok(!('description' in first), 'dashboard widget projection must stay lean');
});

test('GET /seller/stores/:storeId/low-stock meta.count stays exact when rows hit the limit cap (>limit regression)', async (t) => {
  // Regression for the limit-capped count: a store with 57 matches queried at
  // limit=2 must report meta.count=57 (the whole-store badge number), while
  // products stays capped at 2 rows. Previously count was products.length,
  // which lied about the catalog whenever matches exceeded the limit.
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/stores')) return jsonResponse(STORE_ROW);
      if (p.includes('/rest/v1/products')) {
        if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '0-0/57' } });
        return jsonResponse([lowStockRow(2, 0), lowStockRow(1, 3)]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/low-stock?threshold=5&limit=2`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { products: unknown[]; meta: { threshold: number; count: number } };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.products.length, 2, 'rows stay capped by limit');
  assert.equal(json.data.meta.count, 57, 'badge count is the exact whole-store match count, not the capped row count');
});

const ORDER_ID = '77777777-0000-4000-8000-000000000001';
const ORDER_ROW = {
  id: ORDER_ID,
  order_number: 'QA-ORD-1',
  customer_id: SELLER_ID, // same user plays customer here for simplicity
  store_id: STORE_ID,
  status: 'shipped',
  stores: { name: 'QA Seller Store', slug: 'qa-seller-store', owner_id: SELLER_ID },
  created_at: '2026-12-06T01:00:00Z',
};

const STATUS_EVENTS = [
  // the DB orders by created_at asc (placement first) — the API trusts that order
  { id: '88888888-0000-4000-8000-000000000001', from_status: null, to_status: 'confirmed', note: '', created_at: '2026-12-06T01:00:00Z' },
  { id: '88888888-0000-4000-8000-000000000002', from_status: 'confirmed', to_status: 'shipped', note: '', created_at: '2026-12-06T02:00:00Z' },
];

test('GET /orders/:orderId includes the status timeline (additive, back-compatible)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/orders')) {
        // detail lookup is an object-accept maybeSingle
        return jsonResponse(ORDER_ROW);
      }
      if (p.includes('/rest/v1/order_items')) return jsonResponse([]);
      if (p.includes('/rest/v1/order_returns')) return jsonResponse([]);
      if (p.includes('/rest/v1/order_status_events')) return jsonResponse(STATUS_EVENTS);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/orders/${ORDER_ID}`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { order: Record<string, unknown>; returns: unknown[]; statusHistory: { toStatus: string; fromStatus: string | null }[] };
  };
  assert.equal(json.ok, true);
  // existing keys stay untouched
  assert.ok(json.data.order && json.data.returns, 'order + returns keys remain');
  assert.equal(json.data.statusHistory.length, 2);
  // placement event first (created_at asc as the API requests)
  assert.equal(json.data.statusHistory[0]!.toStatus, 'confirmed');
  assert.equal(json.data.statusHistory[0]!.fromStatus, null);
  assert.equal(json.data.statusHistory[1]!.toStatus, 'shipped');
});
