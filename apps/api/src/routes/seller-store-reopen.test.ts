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
const STORE_ID = '99999999-0000-4000-8000-000000000011';

interface CapturedCall {
  url: string;
  method: string;
  body?: string;
}

function storeRow(status: string) {
  return {
    id: STORE_ID,
    owner_id: OWNER_ID,
    slug: 'owned-shop',
    name: 'Owned Shop',
    tagline: 'Tagline',
    description: 'Desc',
    category_id: 'fashion-apparel',
    subcategory_id: 'clothing-store',
    currency: 'USD',
    status,
    is_featured: false,
    rating_avg: 0,
    rating_count: 0,
    follower_count: 0,
    created_at: new Date().toISOString(),
  };
}

/**
 * Mocks the auth/profile/store reads for an owner session and records every
 * PATCH the handler issues against stores/products.
 */
function mockOwnerFetch(captured: CapturedCall[], storeStatus: string, patchedStoreStatus?: string) {
  return (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/profiles')) {
      return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', role: 'seller', full_name: 'Owner', avatar_url: null });
    }
    if (url.includes('/rest/v1/stores') && method === 'GET') {
      return jsonResponse(storeRow(storeStatus));
    }
    if (url.includes('/rest/v1/stores') && method === 'PATCH') {
      captured.push({ url, method, body: init?.body });
      return jsonResponse(storeRow(patchedStoreStatus ?? storeStatus));
    }
    if (url.includes('/rest/v1/products') && method === 'PATCH') {
      captured.push({ url, method, body: init?.body });
      return jsonResponse([]);
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

async function patchStore(payload: Record<string, unknown>) {
  return app.request(
    `/api/v1/seller/stores/${STORE_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    TEST_ENV
  );
}

test('PATCH /seller/stores/:storeId status reopen requires authentication', async () => {
  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'active' }) },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});

test('PATCH status:"active" on a closed (draft) store reopens it and un-archives its products', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, 'draft', 'active'));

  const res = await patchStore({ status: 'active' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { status: string } };
  assert.equal(body.ok, true);
  assert.equal(body.data.status, 'active');

  const storePatch = captured.find((call) => call.url.includes('/rest/v1/stores'));
  assert.ok(storePatch, 'store must be patched');
  const storePayload = JSON.parse(storePatch.body ?? '{}') as Record<string, unknown>;
  assert.equal(storePayload.status, 'active');

  const productPatch = captured.find((call) => call.url.includes('/rest/v1/products'));
  assert.ok(productPatch, 'archived products must be un-archived');
  assert.ok(productPatch.url.includes('status=eq.archived'), 'only archived products are restored');
  const productPayload = JSON.parse(productPatch.body ?? '{}') as Record<string, unknown>;
  assert.equal(productPayload.status, 'active');
});

test('PATCH status:"active" on an admin-suspended store is rejected with 403 and writes nothing', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, 'suspended'));

  const res = await patchStore({ status: 'active' });
  assert.equal(res.status, 403);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'STORE_SUSPENDED');
  assert.equal(captured.length, 0, 'no store or product writes may happen for a suspended store');
});

test('PATCH status:"active" on an already-active store is an idempotent no-op (products untouched)', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, 'active'));

  const res = await patchStore({ status: 'active' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { status: string } };
  assert.equal(body.ok, true);
  assert.equal(body.data.status, 'active');
  assert.equal(
    captured.find((call) => call.url.includes('/rest/v1/products')),
    undefined,
    'an already-live store must not trigger product un-archiving'
  );
});

test('PATCH cannot set a store to draft or suspended (only reopen to active is self-serve)', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, 'active'));

  for (const attempted of ['draft', 'suspended']) {
    const res = await patchStore({ status: attempted });
    assert.equal(res.status, 400, `status "${attempted}" must be rejected by validation`);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(captured.length, 0, 'rejected payloads must not reach the database');
});

test('reopen composes with other settings fields in one PATCH', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, 'draft', 'active'));

  const res = await patchStore({ status: 'active', tagline: 'Back and better' });
  assert.equal(res.status, 200);
  const storePatch = captured.find((call) => call.url.includes('/rest/v1/stores'));
  assert.ok(storePatch, 'store must be patched');
  const storePayload = JSON.parse(storePatch.body ?? '{}') as Record<string, unknown>;
  assert.equal(storePayload.status, 'active');
  assert.equal(storePayload.tagline, 'Back and better');
});
