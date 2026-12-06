import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

const USER_ID = '11111111-1111-4111-8111-111111111111';
const AUTH_TOKEN = 'qa-bearer-recently-viewed-token';

// --- deterministic fixtures -------------------------------------------------
const SOURCE = {
  id: 'aaaaaaaa-0000-4000-8000-000000000000',
  slug: 'qa-source-product',
  store_id: 'st111111-0000-4000-8000-000000000001',
  category_id: 'cat-handmade',
  subcategory_id: 'sub-ceramics',
  tags: ['alpha', 'beta', 'gamma'],
  status: 'active',
  title: 'QA Source Product',
};

// A: same category + subcategory + store, 2 shared tags, featured, high sales
const CAND_A = {
  id: 'aaaaaaaa-0000-4000-8000-00000000000a',
  slug: 'qa-candidate-a',
  store_id: SOURCE.store_id,
  category_id: 'cat-handmade',
  subcategory_id: 'sub-ceramics',
  tags: ['alpha', 'beta'],
  status: 'active',
  is_featured: true,
  rating_avg: 4.5,
  sales_count: 50,
  title: 'QA Candidate A',
};
// B: same category only
const CAND_B = {
  id: 'aaaaaaaa-0000-4000-8000-00000000000b',
  slug: 'qa-candidate-b',
  store_id: 'st222222-0000-4000-8000-000000000002',
  category_id: 'cat-handmade',
  subcategory_id: 'sub-woodwork',
  tags: [],
  status: 'active',
  is_featured: false,
  rating_avg: 3,
  sales_count: 10,
  title: 'QA Candidate B',
};
// C: same store only
const CAND_C = {
  id: 'aaaaaaaa-0000-4000-8000-00000000000c',
  slug: 'qa-candidate-c',
  store_id: SOURCE.store_id,
  category_id: 'cat-posters',
  subcategory_id: 'sub-prints',
  tags: [],
  status: 'active',
  is_featured: false,
  rating_avg: 0,
  sales_count: 0,
  title: 'QA Candidate C',
};

const FILLER_T1 = {
  id: 'aaaaaaaa-0000-4000-8000-0000000000t1',
  slug: 'qa-trending-1',
  store_id: 'st333333-0000-4000-8000-000000000003',
  category_id: 'cat-other',
  subcategory_id: 'sub-other',
  tags: [],
  status: 'active',
  is_featured: true,
  rating_avg: 5,
  sales_count: 500,
  title: 'QA Trending 1',
};
const FILLER_T2 = {
  id: 'aaaaaaaa-0000-4000-8000-0000000000t2',
  slug: 'qa-trending-2',
  store_id: 'st333333-0000-4000-8000-000000000003',
  category_id: 'cat-other',
  subcategory_id: 'sub-other',
  tags: [],
  status: 'active',
  is_featured: false,
  rating_avg: 4,
  sales_count: 400,
  title: 'QA Trending 2',
};

const RV_P1 = {
  id: 'bbbbbbbb-0000-4000-8000-000000000001',
  slug: 'qa-recently-viewed-1',
  store_id: 'st444444-0000-4000-8000-000000000004',
  category_id: 'cat-a',
  subcategory_id: 'sub-a',
  tags: [],
  status: 'active',
  title: 'QA Recently Viewed 1',
  stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', currency: 'EUR' },
};
const RV_P2 = {
  id: 'bbbbbbbb-0000-4000-8000-000000000002',
  slug: 'qa-recently-viewed-2',
  store_id: 'st444444-0000-4000-8000-000000000004',
  category_id: 'cat-a',
  subcategory_id: 'sub-a',
  tags: [],
  status: 'active',
  title: 'QA Recently Viewed 2',
};
// Viewed most recently but archived afterwards -> must drop out of the rail.
const RV_P3_ARCHIVED = {
  id: 'bbbbbbbb-0000-4000-8000-000000000003',
  slug: 'qa-recently-viewed-3',
  store_id: 'st444444-0000-4000-8000-000000000004',
  category_id: 'cat-a',
  subcategory_id: 'sub-a',
  tags: [],
  status: 'archived',
  title: 'QA Recently Viewed 3 (archived)',
};

const AUTH_USER = {
  id: USER_ID,
  email: 'qa-user@example.com',
  user_metadata: { full_name: 'QA User' },
};
const PROFILE_ROW = {
  id: USER_ID,
  email: 'qa-user@example.com',
  role: 'customer',
  full_name: 'QA User',
  avatar_url: null,
};

// --- fetch mock helper -------------------------------------------------------
type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Route supabase-js calls to canned PostgREST-shaped responses:
 *  - auth/v1/user           -> auth user
 *  - rest/v1/profiles       -> profile row
 *  - rest/v1/store_analytics_events -> product_view events (desc)
 *  - rest/v1/products       -> by query shape: `or=` candidates,
 *                              `order=is_featured` filler, `id=in.` hydration,
 *                              else source lookup.
 */
function installFetchMock(
  t: import('node:test').TestContext,
  opts: { events: unknown[]; productsForRecentlyViewed: Record<string, unknown>[] }
) {
  const rawFetch = async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const u = new URL(url);
    const p = u.pathname;

    if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
    if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
    if (p.includes('/rest/v1/store_analytics_events')) return jsonResponse(opts.events);

    if (p.includes('/rest/v1/products')) {
      const params = u.searchParams;
      // postgrest-js strips spaces from the select list ("id,slug,store_id,...")
      const single = params.get('select')?.startsWith('id,slug,store_id');
      if (single) return jsonResponse([SOURCE]); // source lookup for /related
      if (params.get('or')) {
        return jsonResponse([CAND_A, CAND_B, CAND_C, SOURCE]); // candidates (source among them)
      }
      if (params.get('order')?.includes('is_featured')) {
        return jsonResponse([FILLER_T1, FILLER_T2, CAND_A, SOURCE]); // trending fill
      }
      const inParam = params.get('id');
      if (inParam?.startsWith('in.')) {
        // hydration for recently-viewed: return the active rows we prepared
        return jsonResponse(opts.productsForRecentlyViewed);
      }
      return jsonResponse([]);
    }
    return jsonResponse([], 404);
  };
  t.mock.method(globalThis, 'fetch', rawFetch as FetchLike);
}

// --- tests -------------------------------------------------------------------

test('GET /api/v1/me/recently-viewed requires authentication', async () => {
  const res = await app.request('/api/v1/me/recently-viewed', {}, TEST_ENV);
  assert.equal(res.status, 401);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'UNAUTHORIZED');
});

test('GET /api/v1/me/recently-viewed dedups by product, keeps recency order, drops inactive products', async (t) => {
  installFetchMock(t, {
    events: [
      { product_id: RV_P3_ARCHIVED.id, created_at: '2026-12-06T04:00:00Z' },
      { product_id: RV_P1.id, created_at: '2026-12-06T03:00:00Z' },
      { product_id: RV_P2.id, created_at: '2026-12-06T02:00:00Z' },
      { product_id: RV_P1.id, created_at: '2026-12-06T01:00:00Z' },
    ],
    // hydration returns only still-active rows (archived P3 omitted)
    productsForRecentlyViewed: [RV_P1, RV_P2],
  });

  const res = await app.request(
    '/api/v1/me/recently-viewed?limit=12',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; data: { products: { id: string; storeCurrency?: string }[] } };
  assert.equal(json.ok, true);
  assert.deepEqual(
    json.data.products.map((p) => p.id),
    [RV_P1.id, RV_P2.id]
  );
  assert.equal(json.data.products[0]?.storeCurrency, 'EUR');
});

test('GET /api/v1/products/:slug/related ranks by score and excludes the source product', async (t) => {
  installFetchMock(t, { events: [], productsForRecentlyViewed: [] });

  const res = await app.request('/api/v1/products/qa-source-product/related?limit=3', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { products: { id: string }[]; meta: { sourceId: string; count: number; filledWithTrending: boolean } };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.meta.sourceId, SOURCE.id);
  assert.equal(json.data.meta.count, 3);
  assert.equal(json.data.meta.filledWithTrending, false);
  // A (category+subcategory+store+tags+featured) > B (category only) > C (store only)
  assert.deepEqual(
    json.data.products.map((p) => p.id),
    [CAND_A.id, CAND_B.id, CAND_C.id]
  );
  assert.ok(!json.data.products.some((p) => p.id === SOURCE.id), 'source product must not be recommended');
});

test('GET /api/v1/products/:slug/related fills with trending when the scored pool is short', async (t) => {
  installFetchMock(t, { events: [], productsForRecentlyViewed: [] });

  const res = await app.request('/api/v1/products/qa-source-product/related?limit=5', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { products: { id: string }[]; meta: { count: number; filledWithTrending: boolean } };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.meta.count, 5);
  assert.equal(json.data.meta.filledWithTrending, true);
  const ids = json.data.products.map((p) => p.id);
  // 3 scored picks first (in score order), then 2 distinct trending fills
  assert.deepEqual(ids.slice(0, 3), [CAND_A.id, CAND_B.id, CAND_C.id]);
  assert.ok(ids.includes(FILLER_T1.id) && ids.includes(FILLER_T2.id));
  assert.equal(new Set(ids).size, ids.length, 'no duplicates in the related rail');
});
