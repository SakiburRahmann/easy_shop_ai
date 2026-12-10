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

const BUYER_ID = '11111111-2222-4111-8111-111111111111';
const CART_ID = '22222222-2222-4111-8111-111111111111';
const STORE_A = '33333333-3333-4111-8111-111111111111';
const STORE_B = '44444444-4444-4111-8111-111111111111';
const ORDER_ID = '55555555-5555-4111-8111-111111111111';
const AUTH_TOKEN = 'qa-buyer-integrity-token';
const AUTH_USER = { id: BUYER_ID, email: 'buyer@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: BUYER_ID,
  email: 'buyer@example.com',
  role: 'customer',
  full_name: 'QA Buyer',
  avatar_url: null,
};

test('POST /checkout rejects invalid promo code before writing any store order', async (t) => {
  let rpcCalled = false;
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/orders')) return jsonResponse([]);
    if (p.includes('/rest/v1/carts')) return jsonResponse({ id: CART_ID });
    if (p.includes('/rest/v1/cart_items')) {
      return jsonResponse([
        {
          id: 'ci-1',
          cart_id: CART_ID,
          store_id: STORE_A,
          product_id: 'prod-1',
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: 'prod-1',
            title: 'Digital Pack',
            status: 'active',
            fulfillment_type: 'digital',
            track_inventory: false,
            price_cents: 2500,
            wholesale_tiers: [],
          },
          product_variants: null,
          stores: { id: STORE_A, name: 'Store A', slug: 'store-a', owner_id: 'o1', status: 'active' },
        },
      ]);
    }
    if (p.includes('/rest/v1/shipping_profiles')) return jsonResponse(null);
    if (p.includes('/rest/v1/discounts')) return jsonResponse(null);
    if (p.includes('/rest/v1/rpc/create_store_order_atomic')) {
      rpcCalled = true;
      return jsonResponse({});
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'idem-invalid-discount-key',
        paymentMethod: 'cod',
        discountCodesByStore: { [STORE_A]: 'EXPIRED99' },
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'INVALID_DISCOUNT');
  assert.equal(rpcCalled, false);
});

test('POST /checkout rolls back committed Store A order when Store B hits INSUFFICIENT_STOCK race', async (t) => {
  const rpcCalls: string[] = [];
  const clearedOrderPatches: string[] = [];
  let createCount = 0;

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const u = new URL(url);
    const p = u.pathname;
    const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();

    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/orders')) {
      if (method === 'PATCH') {
        const bodyText = typeof (init as { body?: unknown })?.body === 'string' ? String((init as { body: string }).body) : '';
        clearedOrderPatches.push(`${u.searchParams.get('id') ?? ''}:${bodyText}`);
        return jsonResponse({ id: ORDER_ID });
      }
      return jsonResponse([]);
    }
    if (p.includes('/rest/v1/carts')) return jsonResponse({ id: CART_ID });
    if (p.includes('/rest/v1/cart_items')) {
      return jsonResponse([
        {
          id: 'ci-a',
          cart_id: CART_ID,
          store_id: STORE_A,
          product_id: 'prod-a',
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: 'prod-a',
            title: 'Camera Strap',
            status: 'active',
            fulfillment_type: 'physical',
            track_inventory: true,
            stock_qty: 5,
            price_cents: 3000,
            wholesale_tiers: [],
          },
          product_variants: null,
          stores: { id: STORE_A, name: 'Store A', slug: 'store-a', owner_id: 'o1', status: 'active' },
        },
        {
          id: 'ci-b',
          cart_id: CART_ID,
          store_id: STORE_B,
          product_id: 'prod-b',
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: 'prod-b',
            title: 'Film Roll',
            status: 'active',
            fulfillment_type: 'physical',
            track_inventory: true,
            stock_qty: 5,
            price_cents: 1800,
            wholesale_tiers: [],
          },
          product_variants: null,
          stores: { id: STORE_B, name: 'Store B', slug: 'store-b', owner_id: 'o2', status: 'active' },
        },
      ]);
    }
    if (p.includes('/rest/v1/shipping_profiles')) return jsonResponse(null);
    if (p.includes('/rest/v1/rpc/create_store_order_atomic')) {
      createCount += 1;
      rpcCalls.push('create_store_order_atomic');
      if (createCount === 1) {
        return jsonResponse({
          replayed: false,
          order: {
            id: ORDER_ID,
            order_number: 'ES-261206-AAAAAA',
            customer_id: BUYER_ID,
            store_id: STORE_A,
            status: 'confirmed',
            payment_method: 'cod',
            payment_status: 'pending',
            subtotal_cents: 3000,
            discount_cents: 0,
            shipping_cents: 0,
            tax_cents: 0,
            total_cents: 3000,
            created_at: '2026-12-06T00:00:00Z',
            updated_at: '2026-12-06T00:00:00Z',
          },
          items: [],
        });
      }
      return jsonResponse({ message: 'INSUFFICIENT_STOCK: Film Roll' }, 400);
    }
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      rpcCalls.push('restore_stock_atomic');
      return jsonResponse(true);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'idem-multistore-race-key',
        paymentMethod: 'cod',
        shippingAddress: {
          label: 'Home',
          recipientName: 'QA Buyer',
          phone: '+15550100',
          line1: '100 Market St',
          city: 'San Francisco',
          postalCode: '94105',
          country: 'US',
        },
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'INSUFFICIENT_STOCK');
  assert.ok(!rpcCalls.includes('cancel_order_restock'));
  assert.ok(rpcCalls.includes('restore_stock_atomic'));
  assert.ok(
    clearedOrderPatches.some(
      (v) => v.includes(ORDER_ID) && v.includes('"status":"cancelled"') && v.includes('"idempotency_key":null')
    )
  );
});

test('POST /orders/:orderId/returns blocks unshipped physical orders and invalid statuses', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/orders')) {
      return jsonResponse({
        id: ORDER_ID,
        store_id: STORE_A,
        customer_id: BUYER_ID,
        status: 'confirmed',
        payment_status: 'paid',
        total_cents: 4500,
        order_number: 'ES-261206-BBBBBB',
        stores: { owner_id: 'owner-1' },
      });
    }
    if (p.includes('/rest/v1/order_items')) {
      return jsonResponse([{ fulfillment_type: 'physical' }]);
    }
    if (p.includes('/rest/v1/order_returns')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/0' },
      });
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/orders/${ORDER_ID}/returns`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({ reason: 'Changed my mind before dispatch' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'USE_CANCEL_INSTEAD');
});

test('GET /orders rejects invalid ?status= filter cleanly with 400', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/orders?status=made_up_status',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'INVALID_STATUS');
});

test('POST /checkout namespaces idempotency_key per customer and fails closed on foreign customer_id replay', async (t) => {
  const OTHER_BUYER_ID = '99999999-9999-4999-8999-999999999999';
  let capturedIdempotencyKey = '';

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/orders')) return jsonResponse([]);
    if (p.includes('/rest/v1/carts')) return jsonResponse({ id: CART_ID, user_id: BUYER_ID, status: 'active' });
    if (p.includes('/rest/v1/cart_items')) {
      return jsonResponse([
        {
          id: 'ci-a',
          cart_id: CART_ID,
          store_id: STORE_A,
          product_id: 'prod-a',
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: 'prod-a',
            title: 'Digital Guide',
            status: 'active',
            fulfillment_type: 'digital',
            track_inventory: false,
            stock_qty: 999,
            price_cents: 1500,
            wholesale_tiers: [],
            digital_file_url: 'https://cdn.example.com/secret-guide.pdf',
          },
          product_variants: null,
          stores: { id: STORE_A, name: 'Store A', slug: 'store-a', owner_id: 'o1', status: 'active' },
        },
      ]);
    }
    if (p.includes('/rest/v1/shipping_profiles')) return jsonResponse(null);
    if (p.includes('/rest/v1/rpc/create_store_order_atomic')) {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { p_order?: { idempotency_key?: string } };
      capturedIdempotencyKey = String(parsedBody.p_order?.idempotency_key ?? '');
      return jsonResponse({
        replayed: true,
        order: {
          id: ORDER_ID,
          order_number: 'ES-261210-VICTIM',
          customer_id: OTHER_BUYER_ID,
          store_id: STORE_A,
          status: 'confirmed',
          payment_method: 'simulated_card',
          payment_status: 'paid',
          subtotal_cents: 1500,
          discount_cents: 0,
          shipping_cents: 0,
          tax_cents: 0,
          total_cents: 1500,
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-10T00:00:00Z',
        },
        items: [],
      });
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'shared-guessable-key',
        paymentMethod: 'simulated_card',
      }),
    },
    TEST_ENV
  );

  assert.equal(capturedIdempotencyKey, `${BUYER_ID}:shared-guessable-key`);
  assert.equal(res.status, 409);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'IDEMPOTENCY_CONFLICT');
});

test('POST /checkout maps DISCOUNT_EXHAUSTED RPC error cleanly to 409', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/orders')) return jsonResponse([]);
    if (p.includes('/rest/v1/carts')) return jsonResponse({ id: CART_ID, user_id: BUYER_ID, status: 'active' });
    if (p.includes('/rest/v1/cart_items')) {
      return jsonResponse([
        {
          id: 'ci-a',
          cart_id: CART_ID,
          store_id: STORE_A,
          product_id: 'prod-a',
          variant_id: null,
          quantity: 1,
          service_slot: null,
          products: {
            id: 'prod-a',
            title: 'Digital Pack',
            status: 'active',
            fulfillment_type: 'digital',
            track_inventory: false,
            stock_qty: 999,
            price_cents: 2500,
            wholesale_tiers: [],
          },
          product_variants: null,
          stores: { id: STORE_A, name: 'Store A', slug: 'store-a', owner_id: 'o1', status: 'active' },
        },
      ]);
    }
    if (p.includes('/rest/v1/shipping_profiles')) return jsonResponse(null);
    if (p.includes('/rest/v1/discounts')) {
      return jsonResponse({
        id: 'dddddddd-1111-4111-8111-111111111111',
        code: 'ONCEONLY',
        type: 'percentage',
        value: 20,
        min_order_cents: 0,
        max_uses: 1,
        used_count: 0,
        is_active: true,
        expires_at: null,
      });
    }
    if (p.includes('/rest/v1/rpc/create_store_order_atomic')) {
      return jsonResponse({ message: 'DISCOUNT_EXHAUSTED: promo code is no longer available' }, 400);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/checkout',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'idem-discount-race',
        paymentMethod: 'simulated_card',
        discountCodesByStore: { [STORE_A]: 'ONCEONLY' },
      }),
    },
    TEST_ENV
  );

  assert.equal(res.status, 409);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'DISCOUNT_EXHAUSTED');
});

test('CORS middleware honors runtime CORS_ORIGIN and CORS_ALLOWED_ORIGINS Worker bindings', async () => {
  const envWithCustomOrigin = {
    ...TEST_ENV,
    CORS_ORIGIN: 'https://custom-brand.example.com',
  };
  const allowed = await app.request(
    '/api/v1/health',
    { headers: { Origin: 'https://custom-brand.example.com' } },
    envWithCustomOrigin
  );
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), 'https://custom-brand.example.com');

  const blocked = await app.request(
    '/api/v1/health',
    { headers: { Origin: 'https://evil-attacker.example.com' } },
    envWithCustomOrigin
  );
  assert.equal(blocked.headers.get('Access-Control-Allow-Origin'), null);
});
