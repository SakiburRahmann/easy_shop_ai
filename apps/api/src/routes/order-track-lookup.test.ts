import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// Shopper order tracking (2026-12-23, maintainer): POST /stores/:slug/orders/lookup
// — the storefront face of the 09:28Z directive's customer-accounts line.
//
// The contract pinned here:
//  1. BOTH the order number and the billing email are required and must match
//     the same order in the same ACTIVE store — any miss returns the SAME
//     constant 404 body, so the credential pair cannot be probed one half at
//     a time (no enumeration oracle).
//  2. Order-number input is validated against the generated charset
//     (ES-YYMMDD-ABCDEF family) and uppercased before the exact-match query —
//     no wildcard/like surface, no case-sensitivity 404s on honest typos.
//  3. The response is the minimal tracking view: status, payment state,
//     tracking number, placed-at, total, item titles/totals and the status
//     timeline. No address, notes, phone or profile identity.
//  4. The order-lookup brake (10/min/IP, ns 1011) runs BEFORE the handler, so
//     even 404 misses consume budget — a slow pair-guesser hits the wall.
// Pattern mirrors sec19-public-write-brakes.test.ts: app.request +
// X-Forwarded-For (the in-memory limiter keys on clientIp, rate-limit.ts
// CF-Connecting-IP-first) + fetch-mocked PostgREST.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

interface CapturedCall {
  method: string;
  url: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const STORE_ID = 'cccccccc-2300-4000-8000-000000000001';
const STORE_SLUG = 'track-store';
const ORDER_NUMBER = 'ES-261223-ABCDEF';
const EMAIL = 'shopper@example.com';

const ORDER_ROW = {
  order_number: ORDER_NUMBER,
  status: 'shipped',
  payment_status: 'paid',
  tracking_number: 'TRK-88117',
  created_at: '2026-12-21T09:30:00Z',
  total_cents: 8990,
  order_items: [
    {
      title: 'Linen Shirt',
      variant_title: 'M / Ivory',
      quantity: 1,
      line_total_cents: 5990,
      fulfillment_type: 'physical',
    },
    {
      title: 'Care Kit (digital)',
      variant_title: null,
      quantity: 1,
      line_total_cents: 3000,
      fulfillment_type: 'digital',
    },
  ],
  order_status_events: [
    { to_status: 'confirmed', note: '', created_at: '2026-12-21T09:30:05Z' },
    { to_status: 'processing', note: 'Packing', created_at: '2026-12-21T14:02:00Z' },
    { to_status: 'shipped', note: ' handed to courier', created_at: '2026-12-22T08:15:00Z' },
  ],
  profiles: [{ email: EMAIL }],
};

/**
 * Mock covering the two PostgREST reads the endpoint makes. The orders match
 * is decided from the QUERY STRING the server actually sent, so the tests
 * pin the exact-match + uppercased-order-number + lowercased-email behavior,
 * not just the response mapping.
 */
function mockLookupBackend(t: TestContext, opts: { storeFound?: boolean; orderFound?: boolean } = {}) {
  const calls: CapturedCall[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String((init as { method?: string })?.method ?? 'GET');
      calls.push({ method, url });

      if (url.includes('/rest/v1/stores')) {
        return jsonResponse(opts.storeFound === false ? [] : [{ id: STORE_ID }]);
      }
      if (url.includes('/rest/v1/orders')) {
        const params = new URL(url).searchParams;
        const askedNumber = (params.get('order_number') ?? '').replace(/^eq\./, '');
        const askedEmail = (params.get('profiles.email') ?? '').replace(/^eq\./, '');
        const askedStore = (params.get('store_id') ?? '').replace(/^eq\./, '');
        const match =
          opts.orderFound !== false &&
          askedNumber === ORDER_NUMBER &&
          askedEmail === EMAIL &&
          askedStore === STORE_ID;
        return jsonResponse(match ? [ORDER_ROW] : []);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );
  return calls;
}

const postLookup = (body: unknown, ip: string) =>
  app.request(
    `/api/v1/stores/${STORE_SLUG}/orders/lookup`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(body),
    },
    TEST_ENV
  );

test('order lookup: valid pair returns the minimal tracking view with mapped timeline + items', async (t) => {
  const calls = mockLookupBackend(t);
  const res = await postLookup({ orderNumber: ORDER_NUMBER, email: EMAIL }, '203.0.113.71');
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { order: Record<string, unknown> } };
  assert.equal(body.ok, true);

  const order = body.data.order;
  assert.equal(order.orderNumber, ORDER_NUMBER);
  assert.equal(order.status, 'shipped');
  assert.equal(order.paymentStatus, 'paid');
  assert.equal(order.trackingNumber, 'TRK-88117');
  assert.equal(order.placedAt, '2026-12-21T09:30:00Z');
  assert.equal(order.totalCents, 8990);

  const items = order.items as Array<Record<string, unknown>>;
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: 'Linen Shirt',
    variantTitle: 'M / Ivory',
    quantity: 1,
    lineTotalCents: 5990,
    fulfillmentType: 'physical',
  });

  const timeline = order.timeline as Array<Record<string, unknown>>;
  assert.equal(timeline.length, 3);
  assert.deepEqual(timeline[2], { toStatus: 'shipped', note: ' handed to courier', createdAt: '2026-12-22T08:15:00Z' });

  // Privacy: the raw profiles email join never leaks into the response body.
  assert.ok(!JSON.stringify(body).includes(EMAIL), 'customer email must not be echoed back');

  // The query must be an exact, uppercased, lowercased match (asserted on the
  // DECODED params — the raw URL is percent-encoded).
  const ordersCall = calls.find((call) => call.url.includes('/rest/v1/orders'));
  assert.ok(ordersCall, 'orders query issued');
  const sent = new URL(ordersCall.url).searchParams;
  assert.equal(sent.get('order_number'), 'eq.' + ORDER_NUMBER, 'exact uppercased order number');
  assert.equal(sent.get('profiles.email'), 'eq.' + EMAIL, 'inner-joined email filter');
  assert.equal(sent.get('store_id'), 'eq.' + STORE_ID, 'store-scoped');
});

test('order lookup: email mismatch and number mismatch return the SAME constant 404 (no oracle)', async (t) => {
  mockLookupBackend(t);

  const resWrongEmail = await postLookup({ orderNumber: ORDER_NUMBER, email: 'attacker@example.com' }, '203.0.113.72');
  assert.equal(resWrongEmail.status, 404);
  const bodyWrongEmail = (await resWrongEmail.json()) as { ok: boolean; error: { code: string; message: string } };
  assert.equal(bodyWrongEmail.ok, false);
  assert.equal(bodyWrongEmail.error.code, 'ORDER_NOT_FOUND');

  const resWrongNumber = await postLookup({ orderNumber: 'ES-261222-ZZZZZZ', email: EMAIL }, '203.0.113.72');
  assert.equal(resWrongNumber.status, 404);
  const bodyWrongNumber = (await resWrongNumber.json()) as { ok: boolean; error: { code: string; message: string } };

  // Byte-identical failure for every miss: the pair cannot be probed half at a time.
  assert.deepEqual(bodyWrongNumber, bodyWrongEmail);
});

test('order lookup: unknown store slug 404s as STORE_NOT_FOUND (store existence is public — the no-oracle rule guards the orderNumber+email pair, not slugs)', async (t) => {
  const calls = mockLookupBackend(t, { storeFound: false });
  const res = await postLookup({ orderNumber: ORDER_NUMBER, email: EMAIL }, '203.0.113.73');
  assert.equal(res.status, 404);
  const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
  assert.equal(body.error.code, 'STORE_NOT_FOUND');
  // For an unknown store the endpoint never reaches the orders table.
  assert.deepEqual(
    calls.filter((call) => call.url.includes('/rest/v1/orders')),
    [],
    'no orders probe for a store that does not exist'
  );
});

test('order lookup: input normalization — trimmed lowercase number + mixed-case email still match', async (t) => {
  const calls = mockLookupBackend(t);
  const res = await postLookup(
    { orderNumber: '  es-261223-abcdef  ', email: '  Shopper@Example.COM ' },
    '203.0.113.74'
  );
  assert.equal(res.status, 200);
  const ordersCall = calls.find((call) => call.url.includes('/rest/v1/orders'))!;
  const sent = new URL(ordersCall.url).searchParams;
  assert.equal(sent.get('order_number'), 'eq.' + ORDER_NUMBER, 'trimmed + uppercased');
  assert.equal(sent.get('profiles.email'), 'eq.' + EMAIL, 'trimmed + lowercased');
});

test('order lookup: invalid order-number charset and bad email are rejected 400 WITHOUT any DB call', async (t) => {
  const calls = mockLookupBackend(t);
  const badNumbers = [
    "ES-261223-AB'; DROP TABLE orders;--",
    '../../etc/passwd',
    'ES 261223 ABCDEF',
    '',
  ];
  for (const [i, bad] of badNumbers.entries()) {
    const res = await postLookup({ orderNumber: bad, email: EMAIL }, '203.0.113.75');
    assert.equal(res.status, 400, `case ${i}: ${bad}`);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  }
  const resBadEmail = await postLookup({ orderNumber: ORDER_NUMBER, email: 'not-an-email' }, '203.0.113.75');
  assert.equal(resBadEmail.status, 400);

  assert.deepEqual(
    calls.filter((call) => call.url.includes('/rest/v1/stores') || call.url.includes('/rest/v1/orders')),
    [],
    'validation failures must never reach the database'
  );
});

test('order lookup: the 10/min probe brake trips AFTER 10 misses (limiter runs before the handler)', async (t) => {
  mockLookupBackend(t, { orderFound: false });
  const ip = '203.0.113.76'; // unique to this test so the shared limiter store stays isolated
  let saw404 = false;
  let saw429 = false;
  let retryAfter = '';
  for (let i = 0; i < 20; i++) {
    const res = await postLookup({ orderNumber: ORDER_NUMBER, email: EMAIL }, ip);
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
    assert.equal(res.status, 404, `request ${i} must miss honestly until the cap`);
    saw404 = true;
  }
  assert.ok(saw404, 'misses must return the constant 404 under the cap');
  assert.ok(saw429, 'the 11th probe must trip the order-lookup brake');
  assert.notEqual(retryAfter, '', '429 must carry Retry-After');
});
