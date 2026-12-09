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
const GUEST = 'guest_11111111-1111-4111-8111-111111111199';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type FetchLike = typeof globalThis.fetch;

/**
 * GET /cart must mark lines whose product or store is no longer active with
 * `unavailable` so the cart UI can surface unavailability IN PLACE instead of
 * a dead-end 409 at checkout submit (task: draft/suspended-store checkout).
 */
test('GET /cart flags items from a draft/suspended store as unavailable', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/carts?')) {
      return jsonResponse([{ id: CART_ID, status: 'active' }]);
    }
    if (url.includes('/rest/v1/cart_items?')) {
      return jsonResponse([
        {
          id: CART_ID,
          store_id: STORE_ID,
          product_id: PROD_ID,
          variant_id: null,
          quantity: 2,
          service_slot: null,
          products: {
            id: PROD_ID,
            slug: 'suspended-store-product',
            title: 'Suspended Store Product',
            images: [],
            price_cents: 4200,
            stock_qty: 10,
            track_inventory: true,
            fulfillment_type: 'physical',
            wholesale_tiers: [],
            status: 'active',
          },
          product_variants: null,
          stores: {
            id: STORE_ID,
            slug: 'suspended-store',
            name: 'Suspended Store',
            logo_url: null,
            currency: 'USD',
            status: 'suspended',
          },
        },
      ]);
    }
    if (url.includes('/rest/v1/shipping_profiles')) {
      return jsonResponse([]);
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/cart',
    { headers: { 'X-Guest-Token': GUEST } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    data?: { items?: Array<{ id: string; unavailable?: string; product?: { title?: string } }> };
  };
  const items = json.data?.items ?? [];
  assert.equal(items.length, 1);
  assert.equal(items[0]?.unavailable, 'inactive_store');
  assert.equal(items[0]?.product?.title, 'Suspended Store Product');
});

test('GET /cart leaves buyable lines without the unavailable flag', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/carts?')) {
      return jsonResponse([{ id: CART_ID, status: 'active' }]);
    }
    if (url.includes('/rest/v1/cart_items?')) {
      return jsonResponse([
        {
          id: CART_ID,
          store_id: STORE_ID,
          product_id: PROD_ID,
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: PROD_ID,
            slug: 'healthy-product',
            title: 'Healthy Product',
            images: [],
            price_cents: 1800,
            stock_qty: 4,
            track_inventory: true,
            fulfillment_type: 'physical',
            wholesale_tiers: [],
            status: 'active',
          },
          product_variants: null,
          stores: {
            id: STORE_ID,
            slug: 'active-store',
            name: 'Active Store',
            logo_url: null,
            currency: 'USD',
            status: 'active',
          },
        },
      ]);
    }
    if (url.includes('/rest/v1/shipping_profiles')) {
      return jsonResponse([]);
    }
    return jsonResponse([], 404);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/cart',
    { headers: { 'X-Guest-Token': GUEST } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    data?: { items?: Array<{ id: string; unavailable?: string }> };
  };
  const items = json.data?.items ?? [];
  assert.equal(items.length, 1);
  assert.equal(items[0]?.unavailable, undefined);
});
