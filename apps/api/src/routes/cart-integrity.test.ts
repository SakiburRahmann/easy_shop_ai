import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../index.js';
import type { Env } from '../lib/types.js';

const TEST_ENV: Env = {
  SUPABASE_URL: 'https://test-project.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  GEMINI_API_KEY: 'test-gemini-key',
};

const STORE_ID = '11111111-1111-4111-8111-111111111101';
const PROD_ID = '22222222-2222-4222-8222-222222222201';
const CART_ID = '33333333-3333-4333-8333-333333333301';
const ITEM_ID = '44444444-4444-4444-8444-444444444401';
const GUEST = 'guest_11111111-1111-4111-8111-111111111199';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type FetchLike = typeof globalThis.fetch;

test('POST /api/v1/cart/items rejects malformed X-Guest-Token header without auth', async () => {
  const res = await app.request(
    '/api/v1/cart/items',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': 'abc',
      },
      body: JSON.stringify({ productId: PROD_ID, quantity: 1 }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'CART_IDENTITY_REQUIRED');
});

test('POST /api/v1/cart/items blocks products whose store is suspended/inactive', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/products')) {
      return jsonResponse({
        id: PROD_ID,
        store_id: STORE_ID,
        stock_qty: 10,
        track_inventory: true,
        fulfillment_type: 'physical',
        stores: { status: 'suspended' },
      });
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/cart/items',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': GUEST },
      body: JSON.stringify({ productId: PROD_ID, quantity: 1 }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'STORE_UNAVAILABLE');
});

test('POST /api/v1/cart/items requires a serviceSlot for service products', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/products')) {
      return jsonResponse({
        id: PROD_ID,
        store_id: STORE_ID,
        stock_qty: 5,
        track_inventory: false,
        fulfillment_type: 'service',
        stores: { status: 'active' },
      });
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/cart/items',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': GUEST },
      body: JSON.stringify({ productId: PROD_ID, quantity: 1 }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'SERVICE_SLOT_REQUIRED');
});

test('POST /api/v1/cart/items enforces aggregate stock across split service-slot cart lines', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/products')) {
      return jsonResponse({
        id: PROD_ID,
        store_id: STORE_ID,
        stock_qty: 3,
        track_inventory: true,
        fulfillment_type: 'service',
        stores: { status: 'active' },
      });
    }
    if (url.includes('/rest/v1/carts')) {
      return jsonResponse({ id: CART_ID });
    }
    if (url.includes('/rest/v1/cart_items')) {
      return jsonResponse([
        {
          id: ITEM_ID,
          quantity: 2,
          service_slot: { date: '2026-12-10', startTime: '09:00', endTime: '10:00' },
        },
      ]);
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/cart/items',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': GUEST },
      body: JSON.stringify({
        productId: PROD_ID,
        quantity: 2,
        serviceSlot: { date: '2026-12-11', startTime: '11:00', endTime: '12:00' },
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'INSUFFICIENT_STOCK');
});

test('PATCH /api/v1/cart/items/:itemId blocks inactive stores and enforces aggregate sibling stock', async (t) => {
  let siblingMode = false;
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/carts')) {
      return jsonResponse({ id: CART_ID });
    }
    if (url.includes('/rest/v1/cart_items')) {
      if (url.includes(`id=eq.${ITEM_ID}`)) {
        return jsonResponse({
          id: ITEM_ID,
          product_id: PROD_ID,
          variant_id: null,
          products: { status: 'active', stock_qty: 3, track_inventory: true },
          product_variants: null,
          stores: { status: siblingMode ? 'active' : 'suspended' },
        });
      }
      return jsonResponse([{ id: '55555555-5555-4555-8555-555555555501', quantity: 2 }]);
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const suspendedRes = await app.request(
    `/api/v1/cart/items/${ITEM_ID}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': GUEST },
      body: JSON.stringify({ quantity: 1 }),
    },
    TEST_ENV
  );
  assert.equal(suspendedRes.status, 409);
  assert.equal(((await suspendedRes.json()) as { error: { code: string } }).error.code, 'STORE_UNAVAILABLE');

  siblingMode = true;
  const stockRes = await app.request(
    `/api/v1/cart/items/${ITEM_ID}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': GUEST },
      body: JSON.stringify({ quantity: 2 }),
    },
    TEST_ENV
  );
  assert.equal(stockRes.status, 409);
  assert.equal(((await stockRes.json()) as { error: { code: string } }).error.code, 'INSUFFICIENT_STOCK');
});
