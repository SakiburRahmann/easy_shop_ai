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
const SELLER_ID = '99999999-2222-4111-8111-111111111111';
const STORE_ID = '33333333-3333-4111-8111-111111111111';
const ORDER_ID = '55555555-5555-4111-8111-111111111111';

test('POST /orders/:orderId/cancel selects store owner_id and notifies seller on cancellation', async (t) => {
  const notificationPayloads: Array<Record<string, unknown>> = [];
  let sawOwnerIdSelect = false;

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const req = input as { url?: string; method?: string };
    const url = new URL(String(req?.url ?? input));
    const method = String((init as { method?: string })?.method ?? req?.method ?? 'GET').toUpperCase();
    const p = url.pathname;

    if (p.includes('/auth/v1/user')) {
      return jsonResponse({ id: BUYER_ID, email: 'buyer@example.com', user_metadata: {} });
    }
    if (p.includes('/rest/v1/profiles')) {
      return jsonResponse({
        id: BUYER_ID,
        email: 'buyer@example.com',
        role: 'customer',
        full_name: 'Buyer',
        avatar_url: null,
      });
    }
    if (p.includes('/rest/v1/orders')) {
      const sel = url.searchParams.get('select') ?? '';
      if (method === 'PATCH') {
        sawOwnerIdSelect = sel.includes('owner_id');
        return jsonResponse({
          id: ORDER_ID,
          order_number: 'ORD-1001',
          customer_id: BUYER_ID,
          store_id: STORE_ID,
          status: 'cancelled',
          payment_method: 'cod',
          payment_status: 'pending',
          subtotal_cents: 4500,
          discount_cents: 0,
          shipping_cents: 500,
          tax_cents: 0,
          total_cents: 5000,
          stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', owner_id: SELLER_ID },
        });
      }
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-1001',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'confirmed',
        payment_method: 'cod',
        payment_status: 'pending',
        subtotal_cents: 4500,
        discount_cents: 0,
        shipping_cents: 500,
        tax_cents: 0,
        total_cents: 5000,
        stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', owner_id: SELLER_ID },
      });
    }
    if (p.includes('/rest/v1/order_items')) {
      return jsonResponse([
        {
          id: 'oi-1',
          order_id: ORDER_ID,
          product_id: 'prod-1',
          variant_id: null,
          title: 'Wool Coat',
          fulfillment_type: 'physical',
          quantity: 1,
          unit_price_cents: 4500,
          line_total_cents: 4500,
        },
      ]);
    }
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      return jsonResponse(null);
    }
    if (p.includes('/rest/v1/notifications') && method === 'POST') {
      const rawBody = String((init as { body?: string })?.body ?? '{}');
      notificationPayloads.push(JSON.parse(rawBody));
      return jsonResponse({}, 201);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/orders/${ORDER_ID}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer buyer-token' },
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  assert.equal(sawOwnerIdSelect, true);
  assert.equal(notificationPayloads.length, 1);
  assert.equal(notificationPayloads[0]?.user_id, SELLER_ID);
  assert.equal(notificationPayloads[0]?.type, 'order_cancelled');
});
