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

const OWNER_ID = '11111111-4444-4111-8111-111111111111';
const STORE_ID = '99999999-0000-4000-8000-000000000010';

/** Owner-authenticated fetch mock: /auth/v1/user + /rest/v1/profiles + stores. */
function authAsOwner(t: test.TestContext, rest: (url: string, method: string) => Response) {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/auth/v1/user')) {
        return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', user_metadata: {} });
      }
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({
          id: OWNER_ID,
          email: 'owner@example.com',
          role: 'seller',
          full_name: 'Owner',
          avatar_url: null,
        });
      }
      if (url.includes('/rest/v1/stores')) {
        return jsonResponse({
          id: STORE_ID,
          owner_id: OWNER_ID,
          slug: 'owned-shop',
          name: 'Owned Shop',
          status: 'active',
          currency: 'USD',
        });
      }
      return rest(url, method);
    }) as FetchLike
  );
}

function productRow(id: string, createdAt: string) {
  return {
    id,
    store_id: STORE_ID,
    slug: `product-${id.slice(0, 8)}`,
    title: `Product ${id.slice(0, 8)}`,
    subtitle: null,
    description: 'Fixture product',
    brand: null,
    fulfillment_type: 'physical',
    category_id: 'fashion',
    subcategory_id: 'outerwear',
    price_cents: 1000,
    compare_at_price_cents: null,
    stock_qty: 5,
    track_inventory: true,
    status: 'active',
    created_at: createdAt,
    product_variants: [],
  };
}

test('GET /seller/stores/:storeId/products caps the default page at 50 (+1 probe) and reports meta', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/products')) {
      // Return exactly the probe size so hasMore is detectable.
      const rows = Array.from({ length: 51 }, (_, i) =>
        productRow(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, `2026-12-01T00:00:${String(i).padStart(2, '0')}.000000+00:00`)
      );
      return jsonResponse(rows);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ id: string }>;
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 50, 'first page must be capped at the default limit');
  assert.equal(body.meta.limit, 50);
  assert.equal(body.meta.hasMore, true);
  assert.ok(body.meta.nextCursor, 'hasMore page must expose a nextCursor');
  const productsUrl = requestedUrls.find((u) => u.includes('/rest/v1/products'));
  assert.ok(productsUrl, 'products fetch observed');
  const parsed = new URL(productsUrl!);
  assert.equal(parsed.searchParams.get('limit'), '51', 'server probes limit+1 to detect hasMore');
  assert.equal(parsed.searchParams.get('order'), 'created_at.desc,id.desc');
});

test('GET /seller/stores/:storeId/products sends the keyset or-filter when a cursor is supplied', async (t) => {
  const cursor = Buffer.from(
    JSON.stringify({ createdAt: '2026-12-01T00:00:30.000000+00:00', id: '00000000-0000-4000-8000-000000000005' }),
    'utf8'
  ).toString('base64');

  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/products')) {
      return jsonResponse([]);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products?cursor=${encodeURIComponent(cursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const productsUrl = requestedUrls.find((u) => u.includes('/rest/v1/products'));
  assert.ok(productsUrl);
  const parsed = new URL(productsUrl!);
  const orFilter = parsed.searchParams.get('or');
  assert.ok(orFilter, 'keyset or= filter must be applied');
  assert.ok(orFilter!.includes('created_at.lt.2026-12-01T00:00:30.000000+00:00'));
  assert.ok(orFilter!.includes('id.lt.00000000-0000-4000-8000-000000000005'));
});

test('GET /seller/stores/:storeId/products ignores a malformed cursor and still enforces the cap', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/products')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products?cursor=${encodeURIComponent('%%not-base64%%')}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: unknown[]; meta: { hasMore: boolean } };
  assert.equal(body.ok, true);
  assert.equal(body.meta.hasMore, false);
  const productsUrl = requestedUrls.find((u) => u.includes('/rest/v1/products'));
  const parsed = new URL(productsUrl!);
  assert.equal(parsed.searchParams.get('or'), null, 'no keyset filter for malformed cursor');
  assert.equal(parsed.searchParams.get('limit'), '51');
});

test('GET /seller/stores/:storeId/products degrades a forged operator-style cursor to page 1 with store scoping intact', async (t) => {
  // maintainer review P2 on PR #356: the cursor is unsigned client input that is
  // interpolated into a PostgREST or= string. A forged value carrying parens,
  // commas and operator syntax must be rejected wholesale (page-1 fallback),
  // never interpolated.
  const forgedCursor = Buffer.from(
    JSON.stringify({
      createdAt: '2020-01-01),id.neq.(x',
      id: 'not-a-uuid,',
    }),
    'utf8'
  ).toString('base64');

  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/products')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products?cursor=${encodeURIComponent(forgedCursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: unknown[]; meta: { hasMore: boolean } };
  assert.equal(body.ok, true);
  assert.equal(body.meta.hasMore, false, 'forged cursor degrades to a clean first page');
  const productsUrl = requestedUrls.find((u) => u.includes('/rest/v1/products'));
  assert.ok(productsUrl);
  const parsed = new URL(productsUrl!);
  assert.equal(parsed.searchParams.get('or'), null, 'forged cursor must not reach the or= filter');
  assert.equal(parsed.searchParams.get('limit'), '51', 'page-1 cap still enforced');
  assert.equal(
    parsed.searchParams.get('store_id'),
    `eq.${STORE_ID}`,
    'store scoping filter is intact'
  );
});

function quoteRow(id: string, createdAt: string) {
  return {
    id,
    store_id: STORE_ID,
    product_id: 'cccccccc-0000-4000-8000-000000000001',
    customer_id: null,
    quantity: 10,
    target_price_cents: 1500,
    quoted_unit_cents: null,
    status: 'pending',
    notes: 'Need 10 units for a bulk order',
    seller_response: null,
    created_at: createdAt,
    products: { title: 'Fixture Product', slug: 'fixture-product' },
  };
}

test('GET /seller/stores/:storeId/quotes caps the default page at 50 (+1 probe) and reports meta', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/quote_requests')) {
      return jsonResponse(
        Array.from({ length: 51 }, (_, i) =>
          quoteRow(
            `22222222-0000-4000-8000-${String(i).padStart(12, '0')}`,
            `2026-12-05T00:00:${String(i).padStart(2, '0')}.000000+00:00`
          )
        )
      );
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/quotes`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ id: string }>;
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 50, 'the previously unbounded quote history is now capped at the default limit');
  assert.equal(body.meta.limit, 50);
  assert.equal(body.meta.hasMore, true);
  assert.ok(body.meta.nextCursor, 'hasMore page must expose a nextCursor');
  const quotesUrl = requestedUrls.find((u) => u.includes('/rest/v1/quote_requests'));
  assert.ok(quotesUrl, 'quote_requests fetch observed');
  const parsed = new URL(quotesUrl!);
  assert.equal(parsed.searchParams.get('limit'), '51', 'server probes limit+1 to detect hasMore');
  assert.equal(parsed.searchParams.get('order'), 'created_at.desc,id.desc');
  assert.equal(parsed.searchParams.get('store_id'), `eq.${STORE_ID}`);
});

test('GET /seller/stores/:storeId/quotes sends the keyset or-filter when a cursor is supplied', async (t) => {
  const cursor = Buffer.from(
    JSON.stringify({
      createdAt: '2026-12-05T00:00:30.000000+00:00',
      id: '22222222-0000-4000-8000-000000000005',
    }),
    'utf8'
  ).toString('base64');

  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/quote_requests')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/quotes?cursor=${encodeURIComponent(cursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const quotesUrl = requestedUrls.find((u) => u.includes('/rest/v1/quote_requests'));
  assert.ok(quotesUrl);
  const parsed = new URL(quotesUrl!);
  const orFilter = parsed.searchParams.get('or');
  assert.ok(orFilter, 'keyset or= filter must be applied');
  assert.ok(orFilter!.includes('created_at.lt.2026-12-05T00:00:30.000000+00:00'));
  assert.ok(orFilter!.includes('id.lt.22222222-0000-4000-8000-000000000005'));
});

test('GET /seller/stores/:storeId/quotes degrades a forged operator-style cursor to page 1 with store scoping intact', async (t) => {
  // The quote list serves the same unsigned-cursor input as every other
  // seller feed — a forged or= payload must be rejected wholesale.
  const forgedCursor = Buffer.from(
    JSON.stringify({
      createdAt: '2020-01-01),id.neq.(x',
      id: 'not-a-uuid,',
    }),
    'utf8'
  ).toString('base64');

  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/quote_requests')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/quotes?cursor=${encodeURIComponent(forgedCursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: unknown[]; meta: { hasMore: boolean } };
  assert.equal(body.ok, true);
  assert.equal(body.meta.hasMore, false, 'forged cursor degrades to a clean first page');
  const quotesUrl = requestedUrls.find((u) => u.includes('/rest/v1/quote_requests'));
  assert.ok(quotesUrl);
  const parsed = new URL(quotesUrl!);
  assert.equal(parsed.searchParams.get('or'), null, 'forged cursor must not reach the or= filter');
  assert.equal(parsed.searchParams.get('limit'), '51', 'page-1 cap still enforced');
  assert.equal(
    parsed.searchParams.get('store_id'),
    `eq.${STORE_ID}`,
    'store scoping filter is intact'
  );
});

test('GET /seller/stores/:storeId/quotes clamps ?limit above the max of 100', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/quote_requests')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/quotes?limit=500`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const quotesUrl = requestedUrls.find((u) => u.includes('/rest/v1/quote_requests'));
  const parsed = new URL(quotesUrl!);
  assert.equal(parsed.searchParams.get('limit'), '101', 'limit is clamped to 100 (+1 probe)');
});

test('GET /seller/stores/:storeId/customers degrades a forged leadsCursor (calendar-invalid timestamp + non-uuid id) to page 1', async (t) => {
  // Shape-valid but calendar-invalid createdAt + UUID-shaped but wrong id:
  // both must be rejected so nothing forged reaches the or= interpolation.
  const forgedLeadsCursor = Buffer.from(
    JSON.stringify({
      createdAt: '2026-99-99T99:99:99Z',
      id: '00000000-0000-4000-8000-000000000005)  ',
    }),
    'utf8'
  ).toString('base64');

  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/lead_submissions')) return jsonResponse([]);
    if (url.includes('/rest/v1/orders')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/customers?leadsCursor=${encodeURIComponent(forgedLeadsCursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { leads: unknown[] };
    meta: { leads: { hasMore: boolean; nextCursor: string | null } };
  };
  assert.equal(body.ok, true);
  assert.equal(body.meta.leads.hasMore, false, 'forged leadsCursor degrades to a clean first page');
  assert.equal(body.meta.leads.nextCursor, null);
  const leadsUrl = requestedUrls.find((u) => u.includes('/rest/v1/lead_submissions'));
  assert.ok(leadsUrl);
  const parsed = new URL(leadsUrl!);
  assert.equal(parsed.searchParams.get('or'), null, 'forged leadsCursor must not reach the or= filter');
  assert.equal(
    parsed.searchParams.get('store_id'),
    `eq.${STORE_ID}`,
    'leads store scoping filter is intact'
  );
});

test('GET /seller/stores/:storeId/products clamps ?limit above the max of 100', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/products')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products?limit=500`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const productsUrl = requestedUrls.find((u) => u.includes('/rest/v1/products'));
  const parsed = new URL(productsUrl!);
  assert.equal(parsed.searchParams.get('limit'), '101', 'limit is clamped to 100 (+1 probe)');
});

test('GET /seller/stores/:storeId/orders keeps the historical default window of 100 and pages via meta', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/orders')) {
      return jsonResponse(
        Array.from({ length: 101 }, (_, i) => ({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          store_id: STORE_ID,
          order_number: `ORD-${i}`,
          customer_id: OWNER_ID,
          status: 'pending',
          payment_status: 'unpaid',
          total_cents: 500,
          created_at: `2026-12-01T00:00:${String(i).padStart(2, '0')}.000000+00:00`,
          order_items: [],
        }))
      );
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/orders`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ id: string }>;
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  };
  assert.equal(body.data.length, 100);
  assert.equal(body.meta.limit, 100);
  assert.equal(body.meta.hasMore, true);
  assert.ok(body.meta.nextCursor);
});

test('GET /seller/stores/:storeId/abandoned-carts defaults to 50 and exposes a keyset cursor', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/cart_items')) {
      return jsonResponse(
        Array.from({ length: 51 }, (_, i) => ({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          cart_id: `11111111-0000-4000-8000-${String(i).padStart(12, '0')}`,
          quantity: 1,
          created_at: `2026-12-01T00:00:${String(i).padStart(2, '0')}.000000+00:00`,
          products: null,
          carts: null,
        }))
      );
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/abandoned-carts`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ id: string }>;
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  };
  assert.equal(body.data.length, 50);
  assert.equal(body.meta.hasMore, true);
  const cartUrl = requestedUrls.find((u) => u.includes('/rest/v1/cart_items'));
  const parsed = new URL(cartUrl!);
  assert.equal(parsed.searchParams.get('limit'), '51');
});

test('GET /seller/stores/:storeId/customers paginates leads with a keyset cursor and customers by offset', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/orders') && url.includes('select=')) {
      // Orders feed for the customer aggregate (no pagination here by design).
      return jsonResponse([
        {
          customer_id: OWNER_ID,
          status: 'completed',
          total_cents: 4200,
          created_at: '2026-12-01T00:00:00.000000+00:00',
          profiles: { id: OWNER_ID, email: 'buyer@example.com', full_name: 'Buyer', phone: null },
        },
      ]);
    }
    if (url.includes('/rest/v1/lead_submissions')) {
      return jsonResponse(
        Array.from({ length: 51 }, (_, i) => ({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          store_id: STORE_ID,
          name: `Lead ${i}`,
          email: `lead${i}@example.com`,
          subject: 'Quote',
          message: 'hello',
          status: 'new',
          source_page: '/contact',
          created_at: `2026-12-01T00:00:${String(i).padStart(2, '0')}.000000+00:00`,
        }))
      );
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/customers`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { customers: Array<{ id: string }>; leads: Array<{ id: string }> };
    meta: {
      hasMore: boolean;
      customers: { hasMore: boolean; nextCursor: string | null };
      leads: { hasMore: boolean; nextCursor: string | null };
    };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.leads.length, 50, 'leads page is capped');
  assert.equal(body.data.customers.length, 1, 'customer aggregate still served');
  assert.equal(body.meta.leads.hasMore, true);
  assert.ok(body.meta.leads.nextCursor);
  assert.equal(body.meta.customers.hasMore, false);
  assert.equal(body.meta.customers.nextCursor, null);

  const leadsUrl = requestedUrls.find((u) => u.includes('/rest/v1/lead_submissions'));
  const parsed = new URL(leadsUrl!);
  assert.equal(parsed.searchParams.get('limit'), '51');
  assert.equal(parsed.searchParams.get('order'), 'created_at.desc,id.desc');
});

test('GET /seller/stores/:storeId/customers applies the leads keyset filter for leadsCursor', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/lead_submissions')) return jsonResponse([]);
    if (url.includes('/rest/v1/orders')) return jsonResponse([]);
    return jsonResponse([]);
  });

  const cursor = Buffer.from(
    JSON.stringify({ createdAt: '2026-12-01T00:00:30.000000+00:00', id: '00000000-0000-4000-8000-000000000005' }),
    'utf8'
  ).toString('base64');

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/customers?leadsCursor=${encodeURIComponent(cursor)}`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const leadsUrl = requestedUrls.find((u) => u.includes('/rest/v1/lead_submissions'));
  const parsed = new URL(leadsUrl!);
  const orFilter = parsed.searchParams.get('or');
  assert.ok(orFilter, 'leads keyset filter applied');
  assert.ok(orFilter!.includes('id.lt.00000000-0000-4000-8000-000000000005'));
});

// ---------------------------------------------------------------------------
// Safe delete (archive-first): archive-first, purge only after archive.
// ---------------------------------------------------------------------------

const PRODUCT_ID = 'aaaaaaaa-0000-4000-8000-000000000001';

test('DELETE product without purge archives instead of destroying', async (t) => {
  const seen: Array<{ url: string; method: string; body?: string }> = [];
  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/products')) {
      if (method === 'PATCH' || method === 'PUT') {
        seen.push({ url, method });
        return jsonResponse({ id: PRODUCT_ID, status: 'archived' });
      }
      return jsonResponse({ id: PRODUCT_ID, status: 'archived' });
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/${PRODUCT_ID}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { archived: boolean } };
  assert.equal(body.data.archived, true);
  // The default delete must NOT be a DELETE verb against the DB — it is a PATCH
  // flipping status to archived.
  assert.equal(seen.length, 1, 'exactly one mutation reached the DB');
  const req = seen[0]!;
  assert.ok(req.url.includes('/rest/v1/products'));
  assert.equal(req.method, 'PATCH');
});

test('DELETE product with purge refuses a product that is not archived (409 ARCHIVE_FIRST)', async (t) => {
  authAsOwner(t, () => jsonResponse({ id: PRODUCT_ID, status: 'active' }));

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/${PRODUCT_ID}?purge=true`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const body = (await res.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'ARCHIVE_FIRST');
});

test('DELETE product with purge removes an already-archived product', async (t) => {
  const deleteUrls: string[] = [];
  authAsOwner(t, (url, method) => {
    if (method === 'DELETE' && url.includes('/rest/v1/products')) {
      deleteUrls.push(url);
      return jsonResponse({ id: PRODUCT_ID });
    }
    return jsonResponse({ id: PRODUCT_ID, status: 'archived' });
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/${PRODUCT_ID}?purge=true`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { purged: boolean } };
  assert.equal(body.data.purged, true);
  assert.equal(deleteUrls.length, 1);
});

test('DELETE product requires authentication', async () => {
  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/${PRODUCT_ID}`,
    { method: 'DELETE' },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});
