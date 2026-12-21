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

const BUYER_ID = '11111111-1111-4111-8111-111111111111';
const SELLER_ID = '22222222-2222-4222-8222-222222222222';
const STORE_ID = '33333333-3333-4333-8333-333333333333';
const ORDER_ID = '44444444-4444-4444-8444-444444444444';
const RETURN_ID = '55555555-5555-4555-8555-555555555555';

const MIXED_ORDER_ITEMS = [
  {
    id: 'oi-phys',
    order_id: ORDER_ID,
    product_id: 'prod-physical-1',
    variant_id: 'var-physical-1',
    product_title: 'Physical Mug',
    variant_title: 'Black',
    fulfillment_type: 'physical',
    quantity: 2,
    unit_price_cents: 2000,
    line_total_cents: 4000,
  },
  {
    id: 'oi-dig',
    order_id: ORDER_ID,
    product_id: 'prod-digital-1',
    variant_id: null,
    product_title: 'E-Book PDF',
    variant_title: null,
    fulfillment_type: 'digital',
    quantity: 1,
    unit_price_cents: 1500,
    line_total_cents: 1500,
  },
  {
    id: 'oi-svc',
    order_id: ORDER_ID,
    product_id: 'prod-service-1',
    variant_id: null,
    product_title: '1-on-1 Setup Call',
    variant_title: null,
    fulfillment_type: 'service',
    quantity: 1,
    unit_price_cents: 5000,
    line_total_cents: 5000,
  },
];

test('POST /orders/:orderId/cancel restores stock only for physical items in mixed orders (SEC-10)', async (t) => {
  const restoredProducts: Array<{ p_product_id: string; p_variant_id: string | null; p_quantity: number }> = [];
  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
    if (p.includes('/auth/v1/user')) return jsonResponse({ id: BUYER_ID, email: 'b@example.com', user_metadata: {} });
    if (p.includes('/rest/v1/profiles')) return jsonResponse({ id: BUYER_ID, email: 'b@example.com', role: 'customer', full_name: 'Buyer', avatar_url: null });
    if (p.includes('/rest/v1/orders') && method === 'GET') {
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-MIX-1',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'confirmed',
        payment_status: 'paid',
        discount_code: null,
        total_cents: 8500,
        subtotal_cents: 8500,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        stores: { name: 'Mix Store', slug: 'mix-store', owner_id: SELLER_ID, currency: 'USD' },
      });
    }
    if (p.includes('/rest/v1/orders') && method === 'PATCH') {
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-MIX-1',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'cancelled',
        payment_status: 'refunded',
        total_cents: 8500,
        subtotal_cents: 8500,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        stores: { name: 'Mix Store', slug: 'mix-store', owner_id: SELLER_ID, currency: 'USD' },
      });
    }
    if (p.includes('/rest/v1/order_items')) return jsonResponse(MIXED_ORDER_ITEMS);
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      restoredProducts.push(JSON.parse(String((init as { body?: string })?.body ?? '{}')));
      return jsonResponse(null);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/orders/${ORDER_ID}/cancel`,
    { method: 'POST', headers: { Authorization: 'Bearer buyer-tok' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  assert.deepEqual(restoredProducts, [
    { p_product_id: 'prod-physical-1', p_variant_id: 'var-physical-1', p_quantity: 2 },
  ]);
});

test('PATCH /seller/stores/:storeId/orders/:orderId cancel restores stock only for physical items (SEC-10)', async (t) => {
  const restoredProducts: Array<{ p_product_id: string; p_variant_id: string | null; p_quantity: number }> = [];
  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
    if (p.includes('/auth/v1/user')) return jsonResponse({ id: SELLER_ID, email: 's@example.com', user_metadata: {} });
    if (p.includes('/rest/v1/profiles')) return jsonResponse({ id: SELLER_ID, email: 's@example.com', role: 'seller', full_name: 'Seller', avatar_url: null });
    if (p.includes('/rest/v1/stores')) return jsonResponse({ id: STORE_ID, owner_id: SELLER_ID, slug: 'mix-store', name: 'Mix Store', status: 'active' });
    if (p.includes('/rest/v1/orders') && method === 'GET') {
      return jsonResponse({ id: ORDER_ID, status: 'processing', payment_status: 'paid', discount_code: null });
    }
    if (p.includes('/rest/v1/orders') && method === 'PATCH') {
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-MIX-1',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'cancelled',
        payment_status: 'refunded',
        total_cents: 8500,
        subtotal_cents: 8500,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        order_items: MIXED_ORDER_ITEMS,
      });
    }
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      restoredProducts.push(JSON.parse(String((init as { body?: string })?.body ?? '{}')));
      return jsonResponse(null);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/orders/${ORDER_ID}/status`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer seller-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  assert.deepEqual(restoredProducts, [
    { p_product_id: 'prod-physical-1', p_variant_id: 'var-physical-1', p_quantity: 2 },
  ]);
});

test('PATCH /seller/stores/:storeId/returns/:returnId refund guards against double-restock and non-physical items (SEC-10)', async (t) => {
  let orderTransitionCount = 0;
  const restoredProducts: Array<{ p_product_id: string; p_variant_id: string | null; p_quantity: number }> = [];
  let orderAlreadyRefunded = false;

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const u = new URL(url);
    const p = u.pathname;
    const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
    if (p.includes('/auth/v1/user')) return jsonResponse({ id: SELLER_ID, email: 's@example.com', user_metadata: {} });
    if (p.includes('/rest/v1/profiles')) return jsonResponse({ id: SELLER_ID, email: 's@example.com', role: 'seller', full_name: 'Seller', avatar_url: null });
    if (p.includes('/rest/v1/stores')) return jsonResponse({ id: STORE_ID, owner_id: SELLER_ID, slug: 'mix-store', name: 'Mix Store', status: 'active' });
    if (p.includes('/rest/v1/order_returns') && method === 'GET') {
      return jsonResponse({ id: RETURN_ID, status: 'approved' });
    }
    if (p.includes('/rest/v1/order_returns') && method === 'PATCH') {
      return jsonResponse({ id: RETURN_ID, order_id: ORDER_ID, customer_id: BUYER_ID, status: 'refunded', refund_cents: 4000 });
    }
    if (p.includes('/rest/v1/orders') && method === 'PATCH') {
      orderTransitionCount += 1;
      assert.ok(url.includes('status=neq.refunded'), 'orders PATCH must guard status != refunded');
      assert.ok(url.includes('status=neq.cancelled'), 'orders PATCH must guard status != cancelled');
      if (orderAlreadyRefunded) {
        return jsonResponse(null);
      }
      orderAlreadyRefunded = true;
      return jsonResponse({ id: ORDER_ID });
    }
    if (p.includes('/rest/v1/order_items')) return jsonResponse(MIXED_ORDER_ITEMS);
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      restoredProducts.push(JSON.parse(String((init as { body?: string })?.body ?? '{}')));
      return jsonResponse(null);
    }
    return jsonResponse([]);
  }) as FetchLike);

  // First return refund transitions the order and restores ONLY the physical item.
  const firstRes = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/returns/${RETURN_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer seller-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'refunded' }),
    },
    TEST_ENV
  );
  assert.equal(firstRes.status, 200);
  assert.equal(orderTransitionCount, 1);
  assert.deepEqual(restoredProducts, [
    { p_product_id: 'prod-physical-1', p_variant_id: 'var-physical-1', p_quantity: 2 },
  ]);

  // Second return refund on the same already-refunded order must NOT restock again.
  const secondRes = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/returns/${RETURN_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer seller-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'refunded' }),
    },
    TEST_ENV
  );
  assert.equal(secondRes.status, 200);
  assert.equal(orderTransitionCount, 2);
  assert.equal(restoredProducts.length, 1, 'duplicate refund must not call restore_stock_atomic again');
});

test('POST /orders/:orderId/cancel keeps the cancellation but records durable compensation when restock fails (SEC-10 residual)', async (t) => {
  const rpcBodies: string[] = [];
  const auditBodies: Array<Record<string, unknown>> = [];
  const notificationTypes: string[] = [];

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const p = new URL(url).pathname;
    const method = String((init as { method?: string })?.method ?? 'GET').toUpperCase();
    if (p.includes('/auth/v1/user')) return jsonResponse({ id: BUYER_ID, email: 'b@example.com', user_metadata: {} });
    if (p.includes('/rest/v1/profiles')) return jsonResponse({ id: BUYER_ID, email: 'b@example.com', role: 'customer', full_name: 'Buyer', avatar_url: null });
    if (p.includes('/rest/v1/orders') && method === 'GET') {
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-RESTOCK-FAIL',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'confirmed',
        payment_status: 'paid',
        discount_code: null,
        total_cents: 4000,
        subtotal_cents: 4000,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        stores: { name: 'Mix Store', slug: 'mix-store', owner_id: SELLER_ID, currency: 'USD' },
      });
    }
    if (p.includes('/rest/v1/orders') && method === 'PATCH') {
      return jsonResponse({
        id: ORDER_ID,
        order_number: 'ORD-RESTOCK-FAIL',
        customer_id: BUYER_ID,
        store_id: STORE_ID,
        status: 'cancelled',
        payment_status: 'refunded',
        total_cents: 4000,
        subtotal_cents: 4000,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        stores: { name: 'Mix Store', slug: 'mix-store', owner_id: SELLER_ID, currency: 'USD' },
      });
    }
    if (p.includes('/rest/v1/order_items')) return jsonResponse(MIXED_ORDER_ITEMS);
    if (p.includes('/rest/v1/rpc/restore_stock_atomic')) {
      rpcBodies.push(String((init as { body?: string })?.body ?? '{}'));
      // PostgREST-level failure: supabase-js resolves this to { error } — the
      // exact shape the swallowed catch never inspected before the fix.
      return jsonResponse({ code: '40P01', details: null, hint: null, message: 'deadlock detected' }, 400);
    }
    if (p.includes('/rest/v1/admin_action_log') && method === 'POST') {
      auditBodies.push(JSON.parse(String((init as { body?: string })?.body ?? '{}')));
      return jsonResponse(null, 201);
    }
    if (p.includes('/rest/v1/notifications') && method === 'POST') {
      const body = JSON.parse(String((init as { body?: string })?.body ?? '{}')) as { type: string };
      notificationTypes.push(body.type);
      return jsonResponse(null, 201);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/orders/${ORDER_ID}/cancel`,
    { method: 'POST', headers: { Authorization: 'Bearer buyer-tok' } },
    TEST_ENV
  );

  // The cancellation has already committed — the route must still succeed.
  assert.equal(res.status, 200);

  // One immediate retry per physical item before giving up.
  assert.equal(rpcBodies.length, 2, 'failed restore_stock_atomic RPC is retried exactly once');

  // The failure is durable: append-only audit row for incident review.
  assert.equal(auditBodies.length, 1, 'admin_action_log compensation row is written');
  const auditRow = auditBodies[0];
  assert.ok(auditRow, 'audit row captured');
  assert.equal(auditRow.action, 'order.restock_failure');
  assert.equal(auditRow.entity_kind, 'order');
  assert.equal(auditRow.entity_id, ORDER_ID);
  const details = auditRow.details as { source: string; failures: Array<{ product_id: string; error: string }> };
  assert.equal(details.source, 'customer_cancel');
  const firstFailureDetail = details.failures[0];
  assert.ok(firstFailureDetail, 'failure detail captured');
  assert.equal(firstFailureDetail.product_id, 'prod-physical-1');
  assert.equal(firstFailureDetail.error, 'deadlock detected');

  // ...and the store owner is told to reconcile inventory.
  assert.ok(
    notificationTypes.includes('inventory_restock_failed'),
    'store owner receives an inventory_restock_failed notification'
  );
  assert.ok(notificationTypes.includes('order_cancelled'), 'the normal cancellation notification still fires');
});
