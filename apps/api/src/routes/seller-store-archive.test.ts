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
const OTHER_ID = '22222222-4444-4111-8111-222222222222';
const STORE_ID = '99999999-0000-4000-8000-000000000010';

test('DELETE /seller/stores/:storeId requires authentication', async () => {
  const res = await app.request(`/api/v1/seller/stores/${STORE_ID}`, { method: 'DELETE' }, TEST_ENV);
  assert.equal(res.status, 401);
});

test('DELETE /seller/stores/:storeId forbids non-owners', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: OTHER_ID, email: 'other@example.com', user_metadata: {} });
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({ id: OTHER_ID, email: 'other@example.com', role: 'seller', full_name: 'Other', avatar_url: null });
      }
      if (url.includes('/rest/v1/stores')) {
        return jsonResponse({ id: STORE_ID, owner_id: OWNER_ID, slug: 'owned-shop', name: 'Owned Shop', status: 'active' });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer other-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 403);
});

test('DELETE /seller/stores/:storeId archives store and its products for owner', async (t) => {
  let productsPatched = false;
  let storePatched = false;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', user_metadata: {} });
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', role: 'seller', full_name: 'Owner', avatar_url: null });
      }
      if (url.includes('/rest/v1/products') && method === 'PATCH') {
        productsPatched = true;
        return jsonResponse([]);
      }
      if (url.includes('/rest/v1/stores') && method === 'GET') {
        return jsonResponse({
          id: STORE_ID,
          owner_id: OWNER_ID,
          slug: 'owned-shop',
          name: 'Owned Shop',
          tagline: 'Tagline',
          description: 'Desc',
          category_id: 'fashion',
          subcategory_id: 'outerwear',
          currency: 'USD',
          status: 'active',
          is_featured: true,
          rating_avg: 0,
          rating_count: 0,
          follower_count: 0,
          created_at: new Date().toISOString(),
        });
      }
      if (url.includes('/rest/v1/stores') && method === 'PATCH') {
        storePatched = true;
        return jsonResponse({
          id: STORE_ID,
          owner_id: OWNER_ID,
          slug: 'owned-shop',
          name: 'Owned Shop',
          tagline: 'Tagline',
          description: 'Desc',
          category_id: 'fashion',
          subcategory_id: 'outerwear',
          currency: 'USD',
          status: 'archived',
          is_featured: false,
          rating_avg: 0,
          rating_count: 0,
          follower_count: 0,
          created_at: new Date().toISOString(),
        });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { archived: boolean; store: { status: string } } };
  assert.equal(body.ok, true);
  assert.equal(body.data.archived, true);
  assert.equal(body.data.store.status, 'archived');
  assert.equal(productsPatched, true);
  assert.equal(storePatched, true);
});
