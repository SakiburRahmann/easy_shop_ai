import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
  GEMINI_API_KEY: 'test-gemini-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const STORE_ID = '33333333-3333-4111-8111-111111111111';
const PROD_ID = '44444444-4444-4111-8111-111111111111';

test('POST /api/v1/ai/platform omits 0 price bounds and grounds descriptive searchQuery (maintainer F1)', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const u = new URL(String((input as { url?: string })?.url ?? input));
    if (u.hostname === 'generativelanguage.googleapis.com') {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    reply: 'Viewing top-rated wireless headphones for you.',
                    actionType: 'navigate_to_search',
                    searchQuery: 'top-rated wireless headphones',
                    categoryId: 'electronics-tech',
                    subcategoryId: 'audio-cameras-gadgets',
                    minPriceCents: 0,
                    maxPriceCents: 0,
                    sort: 'top_rated',
                    matchedProductIds: [PROD_ID],
                    matchedStoreIds: [STORE_ID],
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    if (u.pathname.includes('/rest/v1/stores')) {
      return jsonResponse([
        {
          id: STORE_ID,
          slug: 'soniclabs-audio',
          name: 'SonicLabs Audio',
          tagline: 'Audio',
          category_id: 'electronics-tech',
          subcategory_id: 'audio-cameras-gadgets',
          rating_avg: 4.9,
          sales_count: 10,
          follower_count: 5,
        },
      ]);
    }
    if (u.pathname.includes('/rest/v1/products')) {
      return jsonResponse([
        {
          id: PROD_ID,
          store_id: STORE_ID,
          slug: 'sonicpro-anc-wireless-headphones',
          title: 'SonicPro ANC Wireless Headphones',
          brand: 'SonicLabs',
          category_id: 'electronics-tech',
          subcategory_id: 'audio-cameras-gadgets',
          fulfillment_type: 'physical',
          price_cents: 4800,
          rating_avg: 4.9,
          sales_count: 10,
          tags: ['anc', 'wireless'],
        },
      ]);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/ai/platform',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Show top-rated wireless headphones' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      actions: Array<{
        type: string;
        query?: string;
        categoryId?: string;
        subcategoryId?: string;
        minPriceCents?: number;
        maxPriceCents?: number;
        sort?: string;
      }>;
      matchedProductIds: string[];
    };
  };
  assert.equal(body.ok, true);
  assert.deepEqual(body.data.matchedProductIds, [PROD_ID]);
  const action = body.data.actions[0]!;
  assert.equal(action.type, 'navigate_to_search');
  assert.equal(action.minPriceCents, undefined, 'minPriceCents=0 must be omitted');
  assert.equal(action.maxPriceCents, undefined, 'maxPriceCents=0 must be omitted');
  assert.equal(action.query, 'wireless headphones', 'descriptive "top-rated" modifier must be stripped');
  assert.equal(action.categoryId, 'electronics-tech');
  assert.equal(action.subcategoryId, 'audio-cameras-gadgets');
  assert.equal(action.sort, 'top_rated');
});


test('POST /api/v1/ai/platform drops ungrounded query when facet filters exist (no 0-result trap)', async (t) => {
  t.mock.method(globalThis, 'fetch', (async (input: unknown): Promise<Response> => {
    const u = new URL(String((input as { url?: string })?.url ?? input));
    if (u.hostname === 'generativelanguage.googleapis.com') {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    reply: 'Here are the best audio products.',
                    actionType: 'navigate_to_search',
                    searchQuery: 'audiophile gear',
                    categoryId: 'electronics-tech',
                    minPriceCents: 9000,
                    maxPriceCents: 1000,
                    sort: 'best_selling',
                    matchedProductIds: [PROD_ID],
                    matchedStoreIds: [STORE_ID],
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    if (u.pathname.includes('/rest/v1/stores')) {
      return jsonResponse([
        {
          id: STORE_ID,
          slug: 'soniclabs-audio',
          name: 'SonicLabs Audio',
          tagline: 'Audio',
          category_id: 'electronics-tech',
          subcategory_id: 'audio-cameras-gadgets',
          rating_avg: 4.9,
          sales_count: 10,
          follower_count: 5,
        },
      ]);
    }
    if (u.pathname.includes('/rest/v1/products')) {
      return jsonResponse([
        {
          id: PROD_ID,
          store_id: STORE_ID,
          slug: 'sonicpro-anc-wireless-headphones',
          title: 'SonicPro ANC Wireless Headphones',
          brand: 'SonicLabs',
          category_id: 'electronics-tech',
          subcategory_id: 'audio-cameras-gadgets',
          fulfillment_type: 'physical',
          price_cents: 4800,
          rating_avg: 4.9,
          sales_count: 10,
          tags: ['anc', 'wireless'],
        },
      ]);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    '/api/v1/ai/platform',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Show best selling audiophile gear' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    data: { actions: Array<{ type: string; query?: string; categoryId?: string; minPriceCents?: number; maxPriceCents?: number }> };
  };
  const action = body.data.actions[0]!;
  assert.equal(action.type, 'navigate_to_search');
  assert.equal(action.categoryId, 'electronics-tech');
  assert.equal(action.query, undefined, 'unmatched descriptive phrase should be omitted when facet filter exists');
  assert.equal(action.minPriceCents, undefined, 'inverted price range must be dropped');
  assert.equal(action.maxPriceCents, undefined, 'inverted price range must be dropped');
});
