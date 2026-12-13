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
const STORE_ID = '99999999-0000-4000-8000-000000000012';
const P1 = 'aaaa1111-0000-4000-8000-000000000001';
const P2 = 'aaaa1111-0000-4000-8000-000000000002';
const P3 = 'aaaa1111-0000-4000-8000-000000000003';

interface CapturedPatch {
  url: string;
  body?: string;
  idsFromUrl: string[];
}

/**
 * Mocks an owner session. The products PATCH captures the request; only the
 * store-scoped ids given in `ownedIds` come back as "updated rows".
 */
function mockOwnerFetch(captured: CapturedPatch[], ownedIds: string[], storeStatus = 'active') {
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
      return jsonResponse({
        id: STORE_ID,
        owner_id: OWNER_ID,
        slug: 'owned-shop',
        name: 'Owned Shop',
        tagline: 'T',
        description: 'D',
        category_id: 'fashion-apparel',
        subcategory_id: 'clothing-store',
        currency: 'USD',
        status: storeStatus,
        is_featured: false,
        rating_avg: 0,
        rating_count: 0,
        follower_count: 0,
        created_at: new Date().toISOString(),
      });
    }
    if (url.includes('/rest/v1/products') && method === 'PATCH') {
      // supabase-js percent-encodes the in.(a,b) parens/commas — decode first.
      const idMatch = decodeURIComponent(url).match(/id=in\.\(([^)]+)\)/);
      const idsFromUrl: string[] = idMatch?.[1] ? idMatch[1].split(',').map((s) => s.trim()) : [];
      captured.push({ url: decodeURIComponent(url), body: init?.body, idsFromUrl });
      const rows = idsFromUrl.filter((id) => ownedIds.includes(id)).map((id) => ({ id }));
      return jsonResponse(rows);
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

function mockOtherFetch() {
  return (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: OTHER_ID, email: 'other@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/profiles')) {
      return jsonResponse({ id: OTHER_ID, email: 'other@example.com', role: 'seller', full_name: 'Other', avatar_url: null });
    }
    if (url.includes('/rest/v1/stores')) {
      return jsonResponse({ id: STORE_ID, owner_id: OWNER_ID, slug: 'owned-shop', name: 'Owned Shop', status: 'active' });
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

async function postBatch(payload: Record<string, unknown>, token = 'owner-token') {
  return app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/batch-status`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    TEST_ENV
  );
}

test('POST batch-status requires authentication', async () => {
  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/batch-status`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productIds: [P1], action: 'archive' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});

test('POST batch-status forbids non-owners', async (t) => {
  t.mock.method(globalThis, 'fetch', mockOtherFetch());
  const res = await postBatch({ productIds: [P1], action: 'archive' }, 'other-token');
  assert.equal(res.status, 403);
});

test('POST batch-status rejects >100 ids, empty ids, bad action, non-uuid ids', async (t) => {
  t.mock.method(globalThis, 'fetch', mockOwnerFetch([], []));

  const tooMany = await postBatch({ productIds: Array.from({ length: 101 }, (_, i) => `aaaa1111-0000-4000-8000-${String(i).padStart(12, '0')}`), action: 'archive' });
  assert.equal(tooMany.status, 400);

  const empty = await postBatch({ productIds: [], action: 'archive' });
  assert.equal(empty.status, 400);

  const badAction = await postBatch({ productIds: [P1], action: 'purge' });
  assert.equal(badAction.status, 400);

  const badUuid = await postBatch({ productIds: ['not-a-uuid'], action: 'archive' });
  assert.equal(badUuid.status, 400);
});

test('POST batch-status archives selected products and reports per-item outcomes', async (t) => {
  const captured: CapturedPatch[] = [];
  // P3 is "not found / not owned" (e.g. another seller's product id).
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, [P1, P2]));

  const res = await postBatch({ productIds: [P1, P2, P3], action: 'archive' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      results: { productId: string; ok: boolean; reason?: string }[];
      updated: number;
      notFound: number;
    };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.updated, 2);
  assert.equal(body.data.notFound, 1);
  const failed = body.data.results.find((r) => !r.ok);
  assert.ok(failed, 'the foreign id must be reported as failed');
  assert.equal(failed!.productId, P3);
  assert.equal(failed!.reason, 'NOT_FOUND_OR_NOT_OWNED');

  assert.equal(captured.length, 1, 'exactly one bulk UPDATE must be issued');
  const patch = captured[0];
  assert.ok(patch, 'a bulk UPDATE must have been issued');
  assert.ok(patch!.url.includes('store_id=eq.' + STORE_ID), 'the UPDATE must be store-scoped');
  assert.deepEqual(patch!.idsFromUrl, [P1, P2, P3]);
  const payload = JSON.parse(patch!.body ?? '{}') as Record<string, unknown>;
  assert.equal(payload.status, 'archived');
});

test('POST batch-status activate maps to active, draft maps to draft', async (t) => {
  const captured: CapturedPatch[] = [];
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, [P1]));

  const activate = await postBatch({ productIds: [P1], action: 'activate' });
  assert.equal(activate.status, 200);
  const first = captured[0];
  assert.ok(first, 'first UPDATE must have been issued');
  assert.equal((JSON.parse(first?.body ?? '{}') as Record<string, unknown>).status, 'active');

  const draft = await postBatch({ productIds: [P1], action: 'draft' });
  assert.equal(draft.status, 200);
  const second = captured[1];
  assert.ok(second, 'second UPDATE must have been issued');
  assert.equal((JSON.parse(second?.body ?? '{}') as Record<string, unknown>).status, 'draft');
});

test('POST batch-status is idempotent: rows already in the target status still report ok', async (t) => {
  const captured: CapturedPatch[] = [];
  // The DB "updates" the row even though it is already archived, and returns it.
  t.mock.method(globalThis, 'fetch', mockOwnerFetch(captured, [P1]));

  const res = await postBatch({ productIds: [P1], action: 'archive' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { updated: number; notFound: number } };
  assert.equal(body.data.updated, 1);
  assert.equal(body.data.notFound, 0);
});
