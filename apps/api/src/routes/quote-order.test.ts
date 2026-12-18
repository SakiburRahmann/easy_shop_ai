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

const BUYER_ID = 'bbbb3333-0000-4000-8000-000000000001';
const OTHER_ID = 'bbbb3333-0000-4000-8000-000000000002';
const S1 = 'cccc3333-0000-4000-8000-000000000001';
const P1 = 'pppp3333-0000-4000-8000-000000000001';
const Q1 = 'dddd3333-0000-4000-8000-000000000001';
const ORD1 = 'eeee3333-0000-4000-8000-000000000001';

const ADDRESS = {
  recipientName: 'Ada Buyer',
  phone: '+8801700000000',
  line1: '12 Quote Street',
  city: 'Dhaka',
  postalCode: '1213',
  country: 'Bangladesh',
};

// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process (same discipline as quote-accept.test.ts).
let tokenSeq = 0;
function nextToken() {
  tokenSeq += 1;
  return `qa-bearer-quoteorder-${tokenSeq}`;
}

interface CapturedWrite {
  url: string;
  method: string;
  body?: string;
}

function makeMockFetch(
  handlers: Array<(url: string, method: string, init?: { method?: string; body?: string }) => Response | undefined>,
  authUser: { id: string; email: string } = { id: BUYER_ID, email: 'buyer@example.com' }
) {
  const captured: CapturedWrite[] = [];
  const fetchMock = (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: authUser.id, email: authUser.email, user_metadata: {} });
    }
    if (method === 'POST' || method === 'PATCH') {
      captured.push({ url: decodeURIComponent(url), method, body: init?.body });
    }
    for (const h of handlers) {
      const res = h(url, method, init);
      if (res) return res;
    }
    return jsonResponse([], 404);
  }) as FetchLike;
  return { captured, fetchMock };
}

function quoteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: Q1,
    store_id: S1,
    customer_id: BUYER_ID,
    quantity: 20,
    quoted_unit_cents: 1500,
    status: 'accepted',
    product_id: P1,
    products: { id: P1, title: 'Wholesale Widget', fulfillment_type: 'physical', status: 'active', digital_file_url: null },
    stores: { id: S1, name: 'Acme Wholesale', slug: 'acme', status: 'active' },
    ...overrides,
  };
}

const ORDER_ROW = {
  id: ORD1,
  order_number: 'ORD-2001',
  customer_id: BUYER_ID,
  store_id: S1,
  status: 'confirmed',
  payment_method: 'cod',
  payment_status: 'pending',
  subtotal_cents: 30000,
  discount_cents: 0,
  shipping_cents: 0,
  tax_cents: 0,
  total_cents: 30000,
  notes: `Converted from quote request ${Q1}`,
};

function rpcOrderResponse(extra: Record<string, unknown> = {}) {
  return jsonResponse({
    order: { ...ORDER_ROW, ...extra },
    items: [
      {
        product_id: P1,
        title: 'Wholesale Widget',
        quantity: 20,
        unit_price_cents: 1500,
        line_total_cents: 30000,
        fulfillment_type: 'physical',
      },
    ],
  });
}

function convertBody(overrides: Record<string, unknown> = {}) {
  return { idempotencyKey: 'conv-attempt-0001', shippingAddress: ADDRESS, ...overrides };
}

async function request(token: string, body: unknown, quoteId = Q1) {
  return app.request(
    `/api/v1/quotes/${quoteId}/order`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    TEST_ENV
  );
}

test('POST /quotes/:id/order requires authentication', async () => {
  const res = await app.request(`/api/v1/quotes/${Q1}/order`, { method: 'POST' }, TEST_ENV);
  assert.equal(res.status, 401);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'UNAUTHORIZED');
});

test('POST /quotes/:id/order rejects malformed quote IDs with 400', async (t) => {
  const { fetchMock } = makeMockFetch([]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody(), 'not-a-uuid');
  assert.equal(res.status, 400);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'INVALID_ID');
});

test('POST /quotes/:id/order returns 404 for another buyer\u2019s quote (no existence leak)', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(quoteRow({ customer_id: OTHER_ID }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 404);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_FOUND');
});

test('POST /quotes/:id/order refuses an unaccepted quote', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(quoteRow({ status: 'quoted' }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_CONVERTIBLE');
});

test('POST /quotes/:id/order refuses a re-conversion with a distinct code', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(quoteRow({ status: 'converted' }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_ALREADY_CONVERTED');
});

test('POST /quotes/:id/order refuses a quote without orderable terms', async (t) => {
  // Product deleted (FK ON DELETE SET NULL) — there is no line item to order.
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(quoteRow({ product_id: null, products: null }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_CONVERTIBLE');
});

test('POST /quotes/:id/order refuses an unavailable product', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(
          quoteRow({
            products: { id: P1, title: 'Wholesale Widget', fulfillment_type: 'physical', status: 'archived' },
          })
        );
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_PRODUCT_UNAVAILABLE');
});

test('POST /quotes/:id/order requires a shipping address for physical goods', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
        return jsonResponse(quoteRow());
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody({ shippingAddress: undefined }));
  assert.equal(res.status, 400);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'INVALID_SHIPPING_ADDRESS');
});

test('POST /quotes/:id/order creates the order at the quoted price through the checkout RPC', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow());
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        // The atomic flip: accepted → converted, scoped to the caller.
        const patchUrl = decodeURIComponent(url);
        assert.ok(patchUrl.includes('status=eq.accepted'), 'flip must be guarded by status=eq.accepted');
        assert.ok(patchUrl.includes(`customer_id=eq.${BUYER_ID}`), 'flip must be scoped to the caller');
        return jsonResponse({ id: Q1, status: 'converted' });
      }
      if (url.includes('/rest/v1/shipping_profiles')) {
        return jsonResponse(null);
      }
      if (url.includes('/rest/v1/rpc/create_store_order_atomic')) {
        return rpcOrderResponse();
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 201);
  const json = (await res.json()) as {
    data: { order: { id: string; subtotalCents: number; totalCents: number; notes: string }; quote: { status: string } };
  };
  assert.equal(json.data.order.id, ORD1);
  // Quoted price × quantity — wholesale tiers never re-discount the quote.
  assert.equal(json.data.order.subtotalCents, 30000);
  assert.equal(json.data.order.totalCents, 30000);
  assert.ok(json.data.order.notes.includes(Q1), 'the order must trace back to its quote');
  assert.equal(json.data.quote.status, 'converted');

  const rpc = captured.find((c) => c.url.includes('/rest/v1/rpc/create_store_order_atomic'));
  assert.ok(rpc, 'the order must be created through create_store_order_atomic');
  const rpcBody = JSON.parse(rpc.body ?? '{}') as {
    p_order: Record<string, unknown>;
    p_items: Array<Record<string, unknown>>;
  };
  assert.equal(rpcBody.p_order.store_id, S1);
  assert.equal(rpcBody.p_order.customer_id, BUYER_ID);
  assert.ok(String(rpcBody.p_order.idempotency_key).startsWith(`${BUYER_ID}:`), 'idempotency key must be customer-scoped');
  assert.equal(rpcBody.p_order.notes, `Converted from quote request ${Q1}`);
  assert.equal(rpcBody.p_order.shipping_address && (rpcBody.p_order.shipping_address as Record<string, unknown>).recipientName, 'Ada Buyer');
  assert.equal(rpcBody.p_items.length, 1);
  assert.equal(rpcBody.p_items[0]!.unit_price_cents, 1500);
  assert.equal(rpcBody.p_items[0]!.line_total_cents, 30000);
});

test('POST /quotes/:id/order restores the quote to accepted when the order write fails', async (t) => {
  const patches: string[] = [];
  const { fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow());
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        const patchUrl = decodeURIComponent(url);
        patches.push(patchUrl);
        return patchUrl.includes('status=eq.accepted')
          ? jsonResponse({ id: Q1, status: 'converted' })
          : jsonResponse({ id: Q1, status: 'accepted' });
      }
      if (url.includes('/rest/v1/shipping_profiles')) {
        return jsonResponse(null);
      }
      if (url.includes('/rest/v1/rpc/create_store_order_atomic')) {
        return new Response(JSON.stringify({ message: 'INSUFFICIENT_STOCK: Wholesale Widget' }), { status: 400 });
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'INSUFFICIENT_STOCK');
  // The compensating restore is guarded by status=eq.converted so only OUR
  // flip is undone — a concurrent conversion is never reversed.
  assert.ok(
    patches.some((p) => p.includes('status=eq.converted') && p.includes(`customer_id=eq.${BUYER_ID}`)),
    'a failed order write must restore the quote to accepted'
  );
});

test('POST /quotes/:id/order skips the address gate for digital goods', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(
          quoteRow({
            products: {
              id: P1,
              title: 'Bulk License Pack',
              fulfillment_type: 'digital',
              status: 'active',
              digital_file_url: 'https://files.example.com/pack.zip',
            },
          })
        );
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        return jsonResponse({ id: Q1, status: 'converted' });
      }
      if (url.includes('/rest/v1/shipping_profiles')) {
        return jsonResponse(null);
      }
      if (url.includes('/rest/v1/rpc/create_store_order_atomic')) {
        return rpcOrderResponse();
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  // No shipping address at all — a digital order must not demand one.
  const res = await request(nextToken(), { idempotencyKey: 'conv-attempt-0002' });
  assert.equal(res.status, 201);
  const rpc = captured.find((c) => c.url.includes('/rest/v1/rpc/create_store_order_atomic'));
  assert.ok(rpc);
  const rpcBody = JSON.parse(rpc.body ?? '{}') as { p_order: Record<string, unknown>; p_items: Array<Record<string, unknown>> };
  assert.equal(rpcBody.p_order.shipping_address, null);
  assert.equal(rpcBody.p_items[0]!.digital_download_url, 'https://files.example.com/pack.zip');
});

test('POST /quotes/:id/order surfaces 409 when the quote changed between read and flip', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow());
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        return jsonResponse(null);
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), convertBody());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_ALREADY_CONVERTED');
});

// ---------------------------------------------------------------------------
// Seller respond guard (PATCH /seller/stores/:id/quotes/:quoteId)
// ---------------------------------------------------------------------------

const OWNER_ID = 'bbbb3333-0000-4000-8000-000000000003';

let sellerTokenSeq = 0;
function nextSellerToken() {
  sellerTokenSeq += 1;
  return `qa-bearer-seller-${sellerTokenSeq}`;
}

async function sellerRespond(token: string, body: Record<string, unknown>) {
  return app.request(
    `/api/v1/seller/stores/${S1}/quotes/${Q1}`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    TEST_ENV
  );
}

function makeSellerMockFetch(
  quoteStatus: string,
  handlers: Array<(url: string, method: string) => Response | undefined> = []
) {
  return makeMockFetch(
    [
      (url) => {
        if (url.includes('/rest/v1/profiles')) {
          return jsonResponse({ id: OWNER_ID, email: 'seller@example.com', role: 'seller' });
        }
        if (url.includes('/rest/v1/stores') && !url.includes('rpc')) {
          return jsonResponse({ id: S1, owner_id: OWNER_ID });
        }
        if (url.includes('/rest/v1/quote_requests') && !url.includes('rpc')) {
          return jsonResponse(quoteRow({ status: quoteStatus }));
        }
        return undefined;
      },
      ...handlers,
    ],
    { id: OWNER_ID, email: 'seller@example.com' }
  );
}

test('PATCH seller quote refuses to rewrite a buyer-accepted quote', async (t) => {
  const { fetchMock } = makeSellerMockFetch('accepted');
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await sellerRespond(nextSellerToken(), {
    status: 'quoted',
    quotedUnitCents: 999,
    sellerResponse: 'price changed after the fact',
  });
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_LOCKED');
});

test('PATCH seller quote refuses to rewrite a converted quote', async (t) => {
  const { fetchMock } = makeSellerMockFetch('converted');
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await sellerRespond(nextSellerToken(), { status: 'declined' });
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_LOCKED');
});

test('PATCH seller quote can still re-open a declined quote', async (t) => {
  const { fetchMock } = makeSellerMockFetch('declined', [
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        const patchUrl = decodeURIComponent(url);
        assert.ok(
          patchUrl.includes('status=in.("pending","quoted","declined")'),
          'the guarded update must only match seller-actionable rows'
        );
        return jsonResponse(quoteRow({ status: 'quoted', quoted_unit_cents: 1500 }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await sellerRespond(nextSellerToken(), { status: 'quoted', quotedUnitCents: 1500 });
  assert.equal(res.status, 200);
});
