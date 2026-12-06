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

const USER_ID = '11111111-4444-4111-8111-111111111111';
const AUTH_TOKEN = 'qa-bearer-review-votes-token';
const AUTH_USER = { id: USER_ID, email: 'qa-votes@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: USER_ID,
  email: 'qa-votes@example.com',
  role: 'customer',
  full_name: 'QA Voter',
  avatar_url: null,
};

const PRODUCT_ID = '99999999-0000-4000-8000-000000000001';
const REVIEW_R1 = '99999999-0000-4000-8000-0000000000a1';
const REVIEW_R2 = '99999999-0000-4000-8000-0000000000b2';

test('POST review vote requires authentication', async () => {
  const res = await app.request(
    `/api/v1/products/${PRODUCT_ID}/reviews/${REVIEW_R1}/votes`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vote: 1 }) },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});

test('POST review vote rejects malformed ids with 400', async (t) => {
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
    `/api/v1/products/not-a-uuid/reviews/${REVIEW_R1}/votes`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${AUTH_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ vote: 1 }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'INVALID_ID');
});

test('POST review vote upserts a +1 vote for an existing review', async (t) => {
  let upsertBody: unknown = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { body?: string; method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (url.includes('/rest/v1/product_reviews') && method === 'GET') {
        // object-accept lookup: review exists and belongs to the product
        return jsonResponse({ id: REVIEW_R1 });
      }
      if (url.includes('/rest/v1/product_review_votes') && method === 'POST') {
        upsertBody = JSON.parse(init?.body ?? '{}');
        return jsonResponse([], 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/products/${PRODUCT_ID}/reviews/${REVIEW_R1}/votes`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${AUTH_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ vote: 1 }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 201);
  const json = (await res.json()) as { ok: boolean; data: { saved: boolean; vote: number } };
  assert.equal(json.ok, true);
  assert.equal(json.data.saved, true);
  assert.equal(json.data.vote, 1);

  const row = upsertBody as { review_id?: string; user_id?: string; vote?: number } | null;
  assert.ok(row, 'upsert row must be captured');
  assert.equal(row!.review_id, REVIEW_R1);
  assert.equal(row!.user_id, USER_ID);
  assert.equal(row!.vote, 1);
});

const PDP_PRODUCT = {
  id: PRODUCT_ID,
  slug: 'qa-vote-product',
  title: 'QA Vote Product',
  store_id: 'st111111-0000-4000-8000-000000000001',
  category_id: 'cat-x',
  subcategory_id: 'sub-x',
  status: 'active',
  tags: [],
  stores: { name: 'Vote Store', slug: 'vote-store' },
};

const PDP_REVIEWS = [
  {
    id: REVIEW_R1,
    rating: 5,
    title: 'Great',
    body: 'Loved it',
    created_at: '2026-12-06T01:00:00Z',
    profiles: { full_name: 'Ana', avatar_url: null },
  },
  {
    id: REVIEW_R2,
    rating: 3,
    title: 'Okay',
    body: 'Fine',
    created_at: '2026-12-06T02:00:00Z',
    profiles: { full_name: 'Bo', avatar_url: null },
  },
];

const PDP_VOTES = [
  { review_id: REVIEW_R1, vote: 1 },
  { review_id: REVIEW_R1, vote: 1 },
  { review_id: REVIEW_R1, vote: -1 },
  { review_id: REVIEW_R2, vote: -1 },
];

test('GET /products/:slug PDP payload aggregates helpfulness counts per review', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/rest/v1/products')) {
        if (u.searchParams.get('or')) return jsonResponse([]); // cross-sell query
        // PDP source lookup: select=*,stores(*) with object accept
        return jsonResponse(PDP_PRODUCT);
      }
      if (p.includes('/rest/v1/product_variants')) return jsonResponse([]);
      if (p.includes('/rest/v1/product_reviews')) return jsonResponse(PDP_REVIEWS);
      if (p.includes('/rest/v1/product_qna')) return jsonResponse([]);
      if (p.includes('/rest/v1/product_review_votes')) return jsonResponse(PDP_VOTES);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/products/qa-vote-product', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { reviews: { id: string; helpfulCount: number; notHelpfulCount: number }[] };
  };
  assert.equal(json.ok, true);
  const r1 = json.data.reviews.find((r) => r.id === REVIEW_R1)!;
  const r2 = json.data.reviews.find((r) => r.id === REVIEW_R2)!;
  assert.equal(r1.helpfulCount, 2);
  assert.equal(r1.notHelpfulCount, 1);
  assert.equal(r2.helpfulCount, 0);
  assert.equal(r2.notHelpfulCount, 1);
});

test('GET /products/:slug hydrates userVote when authenticated and sets private Cache-Control', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/products')) {
        if (u.searchParams.get('or')) return jsonResponse([]);
        return jsonResponse({ ...PDP_PRODUCT, stores: { name: 'EuroShop', slug: 'euroshop', currency: 'EUR' } });
      }
      if (p.includes('/rest/v1/product_variants')) return jsonResponse([]);
      if (p.includes('/rest/v1/product_reviews')) return jsonResponse(PDP_REVIEWS);
      if (p.includes('/rest/v1/product_qna')) return jsonResponse([]);
      if (p.includes('/rest/v1/product_review_votes')) {
        return jsonResponse([
          { review_id: REVIEW_R1, user_id: USER_ID, vote: 1 },
          { review_id: REVIEW_R2, user_id: '22222222-4444-4111-8111-111111111111', vote: -1 },
        ]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/products/qa-vote-product',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'private, max-age=0, must-revalidate');
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      product: { storeCurrency?: string };
      reviews: { id: string; userVote: number | null }[];
    };
  };
  assert.equal(json.data.product.storeCurrency, 'EUR');
  assert.equal(json.data.reviews.find((r) => r.id === REVIEW_R1)?.userVote, 1);
  assert.equal(json.data.reviews.find((r) => r.id === REVIEW_R2)?.userVote, null);
});
