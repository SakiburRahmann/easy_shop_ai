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

const ADMIN_ID = '99999999-1111-4111-8111-111111111111';
const S1 = 'bbbb1111-0000-4000-8000-000000000001';
const S2 = 'bbbb1111-0000-4000-8000-000000000002';
const S3 = 'bbbb1111-0000-4000-8000-000000000003';
const P1 = 'cccc1111-0000-4000-8000-000000000001';
const P2 = 'cccc1111-0000-4000-8000-000000000002';

interface CapturedPatch {
  url: string;
  body?: string;
  idsFromUrl: string[];
}

// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process, so a shared token would leak one test's role into later
// tests (same discipline as admin-overview.test.ts).
let tokenSeq = 0;
function nextToken() {
  tokenSeq += 1;
  return `qa-bearer-adminbulk-${tokenSeq}`;
}

/**
 * Mocks a super-admin session. The stores/products PATCH captures the bulk
 * UPDATE; only the ids given in `knownIds` come back as "updated rows", so
 * unknown/foreign ids exercise the notFound branch of the per-item report.
 */
function mockAdminFetch(
  captured: CapturedPatch[],
  knownIds: string[],
  table: 'stores' | 'products' = 'stores',
) {
  return (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: ADMIN_ID, email: 'super-admin@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/profiles')) {
      return jsonResponse({
        id: ADMIN_ID,
        email: 'super-admin@example.com',
        role: 'super_admin',
        full_name: 'QA Super Admin',
        avatar_url: null,
      });
    }
    if (url.includes(`/rest/v1/${table}`) && method === 'PATCH') {
      // supabase-js percent-encodes the in.(a,b) parens/commas — decode first.
      const idMatch = decodeURIComponent(url).match(/id=in\.\(([^)]+)\)/);
      const idsFromUrl: string[] = idMatch?.[1] ? idMatch[1].split(',').map((s) => s.trim()) : [];
      captured.push({ url: decodeURIComponent(url), body: init?.body, idsFromUrl });
      const rows = idsFromUrl.filter((id) => knownIds.includes(id)).map((id) => ({ id }));
      return jsonResponse(rows);
    }
    // Migration 2016: every successful admin mutation writes an audit row
    // (routes/admin.ts -> lib/audit.ts). Accept the insert so the mutation
    // succeeds; the trail itself is asserted in admin-audit.test.ts.
    if (url.includes('/rest/v1/admin_action_log') && method === 'POST') {
      return jsonResponse({}, 201);
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

function mockSellerFetch() {
  return (async (input: unknown): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: S1, email: 'seller@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/profiles')) {
      return jsonResponse({ id: S1, email: 'seller@example.com', role: 'seller', full_name: 'Seller', avatar_url: null });
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

async function postBatch(path: string, payload: Record<string, unknown>, token?: string) {
  return app.request(
    path,
    {
      method: 'POST',
      headers: token
        ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
        : { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    TEST_ENV,
  );
}

test('admin batch-status requires authentication', async () => {
  const storesRes = await postBatch('/api/v1/admin/stores/batch-status', { ids: [S1], action: 'suspend' });
  assert.equal(storesRes.status, 401);

  const productsRes = await postBatch('/api/v1/admin/products/batch-status', { ids: [P1], action: 'activate' });
  assert.equal(productsRes.status, 401);
});

test('admin batch-status forbids non-super-admins', async (t) => {
  t.mock.method(globalThis, 'fetch', mockSellerFetch());
  const res = await postBatch('/api/v1/admin/stores/batch-status', { ids: [S1], action: 'suspend' }, nextToken());
  assert.equal(res.status, 403);
  const body = (await res.json()) as { error?: { code?: string } };
  assert.equal(body.error?.code, 'FORBIDDEN');
});

test('admin batch-status rejects >100 ids, empty ids, bad action, non-uuid ids', async (t) => {
  t.mock.method(globalThis, 'fetch', mockAdminFetch([], []));

  const tooMany = await postBatch('/api/v1/admin/stores/batch-status', {
    ids: Array.from({ length: 101 }, (_, i) => `dddd1111-0000-4000-8000-${String(i).padStart(12, '0')}`),
    action: 'suspend',
  }, nextToken());
  assert.equal(tooMany.status, 400);

  const empty = await postBatch('/api/v1/admin/stores/batch-status', { ids: [], action: 'suspend' }, nextToken());
  assert.equal(empty.status, 400);

  const badAction = await postBatch('/api/v1/admin/stores/batch-status', { ids: [S1], action: 'purge' }, nextToken());
  assert.equal(badAction.status, 400);

  const badUuid = await postBatch('/api/v1/admin/stores/batch-status', { ids: ['not-a-uuid'], action: 'suspend' }, nextToken());
  assert.equal(badUuid.status, 400);
});

test('admin stores batch-status suspends selected stores and reports per-item outcomes', async (t) => {
  const captured: CapturedPatch[] = [];
  // S3 is "not found" (e.g. a deleted store id).
  t.mock.method(globalThis, 'fetch', mockAdminFetch(captured, [S1, S2], 'stores'));

  const res = await postBatch('/api/v1/admin/stores/batch-status', { ids: [S1, S2, S3], action: 'suspend' }, nextToken());
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      results: { id: string; ok: boolean; reason?: string }[];
      updated: number;
      notFound: number;
    };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.updated, 2);
  assert.equal(body.data.notFound, 1);
  const failed = body.data.results.find((r) => !r.ok);
  assert.ok(failed, 'the unknown id must be reported as failed');
  assert.equal(failed!.id, S3);
  assert.equal(failed!.reason, 'NOT_FOUND');

  assert.equal(captured.length, 1, 'exactly one bulk UPDATE must be issued');
  const patch = captured[0];
  assert.ok(patch, 'a bulk UPDATE must have been issued');
  assert.deepEqual(patch!.idsFromUrl, [S1, S2, S3]);
  const payload = JSON.parse(patch!.body ?? '{}') as Record<string, unknown>;
  assert.equal(payload.status, 'suspended');
});

test('admin products batch-status activate maps to active', async (t) => {
  const captured: CapturedPatch[] = [];
  t.mock.method(globalThis, 'fetch', mockAdminFetch(captured, [P1, P2], 'products'));

  const res = await postBatch('/api/v1/admin/products/batch-status', { ids: [P1, P2], action: 'activate' }, nextToken());
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { updated: number; notFound: number } };
  assert.equal(body.ok, true);
  assert.equal(body.data.updated, 2);
  assert.equal(body.data.notFound, 0);

  assert.equal(captured.length, 1);
  const payload = JSON.parse(captured[0]?.body ?? '{}') as Record<string, unknown>;
  assert.equal(payload.status, 'active');
});

test('admin batch-status is idempotent: rows already in the target status still report ok', async (t) => {
  const captured: CapturedPatch[] = [];
  // The DB "updates" the row even though it is already suspended, and returns it.
  t.mock.method(globalThis, 'fetch', mockAdminFetch(captured, [S1], 'stores'));

  const res = await postBatch('/api/v1/admin/stores/batch-status', { ids: [S1], action: 'suspend' }, nextToken());
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { updated: number; notFound: number } };
  assert.equal(body.data.updated, 1);
  assert.equal(body.data.notFound, 0);
});
