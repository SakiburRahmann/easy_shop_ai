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
const REV1 = 'eeee1111-0000-4000-8000-000000000001';
const U2 = 'ffff1111-0000-4000-8000-000000000002';

// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process (same discipline as admin-bulk-actions.test.ts).
let tokenSeq = 0;
function nextToken() {
  tokenSeq += 1;
  return `qa-bearer-adminaudit-${tokenSeq}`;
}

interface CapturedAudit {
  url: string;
  body?: string;
}

/**
 * Builds a fetch mock for the super-admin session that, beyond the caller's
 * per-test handlers, intercepts inserts into /rest/v1/admin_action_log and
 * records them so tests can assert the audit trail.
 */
function makeMockFetch(
  handlers: Array<(url: string, method: string, init?: { method?: string; body?: string }) => Response | undefined>,
) {
  const captured: CapturedAudit[] = [];
  const fetchMock = (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/rest/v1/admin_action_log') && method === 'POST') {
      captured.push({ url: decodeURIComponent(url), body: init?.body });
      return jsonResponse({}, 201);
    }
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: ADMIN_ID, email: 'super-admin@example.com', user_metadata: {} });
    }
    // Per-test handlers run BEFORE the built-in profiles fallback: the audit
    // pre-reads also GET /rest/v1/profiles (user role transition target), and
    // the built-in would otherwise answer those with the actor's row.
    for (const h of handlers) {
      const res = h(url, method, init);
      if (res) return res;
    }
    if (url.includes('/rest/v1/profiles') && method === 'GET') {
      return jsonResponse({
        id: ADMIN_ID,
        email: 'super-admin@example.com',
        role: 'super_admin',
        full_name: 'QA Super Admin',
        avatar_url: null,
      });
    }
    return jsonResponse([], 404);
  }) as FetchLike;
  return { captured, fetchMock };
}

function parseAuditRows(captured: CapturedAudit[]): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const c of captured) {
    const parsed = JSON.parse(c.body ?? 'null') as unknown;
    if (Array.isArray(parsed)) rows.push(...(parsed as Array<Record<string, unknown>>));
    else if (parsed) rows.push(parsed as Record<string, unknown>);
  }
  return rows;
}

async function request(
  path: string,
  method: 'PATCH' | 'POST' | 'GET',
  payload?: Record<string, unknown>,
  token?: string,
) {
  return app.request(
    path,
    {
      method,
      headers: token
        ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
        : { 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
    },
    TEST_ENV,
  );
}

const STORE_ROW = {
  id: S1,
  owner_id: U2,
  slug: 'audit-store',
  name: 'Audit Store',
  tagline: '',
  description: '',
  category_id: U2,
  subcategory_id: U2,
  status: 'suspended',
  is_featured: false,
  currency: 'USD',
};

test('PATCH /admin/stores/:id writes an audit row with actor, action, entity and from/to', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/stores') && method === 'GET') {
        return jsonResponse([{ status: 'active', is_featured: false }]);
      }
      if (url.includes('/rest/v1/stores') && method === 'PATCH') {
        return jsonResponse(STORE_ROW);
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);

  const res = await request(`/api/v1/admin/stores/${S1}`, 'PATCH', { status: 'suspended' }, nextToken());
  assert.equal(res.status, 200);

  const rows = parseAuditRows(captured);
  assert.equal(rows.length, 1);
  const row = rows[0]!;
  assert.ok(row, 'the audit row must be written');
  assert.equal(row.actor_id, ADMIN_ID);
  assert.equal(row.action, 'store.status_update');
  assert.equal(row.entity_kind, 'store');
  assert.equal(row.entity_id, S1);
  assert.deepEqual(row.details, { status: { from: 'active', to: 'suspended' } });
});

test('store batch-status writes one audit row per mutated store with per-row from/to', async (t) => {
  const S2 = 'bbbb1111-0000-4000-8000-000000000002';
  const S3 = 'bbbb1111-0000-4000-8000-000000000003';
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/stores') && method === 'GET') {
        return jsonResponse([
          { id: S1, status: 'active' },
          { id: S2, status: 'suspended' },
        ]);
      }
      if (url.includes('/rest/v1/stores') && method === 'PATCH') {
        return jsonResponse([{ id: S1 }, { id: S2 }]);
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);

  const res = await request(
    '/api/v1/admin/stores/batch-status',
    'POST',
    { ids: [S1, S2, S3], action: 'suspend' },
    nextToken(),
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: { updated: number; notFound: number } };
  assert.equal(body.data.updated, 2);
  assert.equal(body.data.notFound, 1);

  const rows = parseAuditRows(captured);
  assert.equal(rows.length, 2); // S3 was never mutated — no audit row for it
  const byId = new Map(rows.map((r) => [String(r.entity_id), r]));
  assert.deepEqual(
    [...byId.keys()].sort(),
    [S1, S2].sort(),
  );
  const s1 = byId.get(S1) as Record<string, unknown>;
  assert.equal(s1.actor_id, ADMIN_ID);
  assert.equal(s1.action, 'store.batch_status');
  assert.deepEqual(s1.details, {
    from: 'active',
    to: 'suspended',
    batch: { requested: 3, notFound: 1 },
  });
});

test('PATCH /admin/moderation/:kind/:id writes an audit row with from/to', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/product_reviews') && method === 'GET') {
        return jsonResponse([{ status: 'published' }]);
      }
      if (url.includes('/rest/v1/product_reviews') && method === 'PATCH') {
        return jsonResponse({ id: REV1, status: 'hidden' });
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);

  const res = await request(
    `/api/v1/admin/moderation/product-review/${REV1}`,
    'PATCH',
    { status: 'hidden' },
    nextToken(),
  );
  assert.equal(res.status, 200);

  const rows = parseAuditRows(captured);
  assert.equal(rows.length, 1);
  const modRow = rows[0]!;
  assert.ok(modRow, 'the audit row must be written');
  assert.equal(modRow.action, 'moderation.status_update');
  assert.equal(modRow.entity_kind, 'product-review');
  assert.equal(modRow.entity_id, REV1);
  assert.deepEqual(modRow.details, { from: 'published', to: 'hidden' });
});

test('PATCH /admin/users/:userId writes an audit row for the role transition (no PII)', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/profiles') && method === 'GET' && url.includes(`id=eq.${U2}`)) {
        return jsonResponse([{ role: 'seller' }]);
      }
      if (url.includes('/rest/v1/profiles') && method === 'PATCH') {
        return jsonResponse({
          id: U2,
          email: 'target@example.com',
          full_name: 'Target User',
          avatar_url: null,
          role: 'super_admin',
          created_at: '2026-01-01T00:00:00Z',
        });
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);

  const res = await request(`/api/v1/admin/users/${U2}`, 'PATCH', { role: 'super_admin' }, nextToken());
  assert.equal(res.status, 200);

  const rows = parseAuditRows(captured);
  assert.equal(rows.length, 1);
  const roleRow = rows[0]!;
  assert.ok(roleRow, 'the audit row must be written');
  assert.equal(roleRow.action, 'user.role_update');
  assert.equal(roleRow.entity_kind, 'user');
  assert.equal(roleRow.entity_id, U2);
  assert.deepEqual(roleRow.details, { from: 'seller', to: 'super_admin' });
});

test('a failed audit insert fails the request loudly (AUDIT_LOG_ERROR)', async (t) => {
  const captured: CapturedAudit[] = [];
  const fetchMock = (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/rest/v1/admin_action_log') && method === 'POST') {
      captured.push({ url, body: init?.body });
      return jsonResponse({ message: 'insert blocked', code: '42501' }, 400);
    }
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: ADMIN_ID, email: 'super-admin@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/profiles') && method === 'GET') {
      return jsonResponse({ id: ADMIN_ID, email: 'super-admin@example.com', role: 'super_admin', full_name: '', avatar_url: null });
    }
    if (url.includes('/rest/v1/stores') && method === 'GET') {
      return jsonResponse([{ status: 'active', is_featured: false }]);
    }
    if (url.includes('/rest/v1/stores') && method === 'PATCH') {
      return jsonResponse(STORE_ROW);
    }
    return jsonResponse([], 404);
  }) as FetchLike;
  t.mock.method(globalThis, 'fetch', fetchMock);

  const res = await request(`/api/v1/admin/stores/${S1}`, 'PATCH', { status: 'suspended' }, nextToken());
  assert.equal(res.status, 500);
  const body = (await res.json()) as { error?: { code?: string } };
  assert.equal(body.error?.code, 'AUDIT_LOG_ERROR');
  assert.equal(captured.length, 1); // the insert WAS attempted — the trail must not fail silently
});

test('GET /admin/action-log returns camelCase entries paginated, super-admin only', async (t) => {
  const LOG_ID = 'aaaa1111-0000-4000-8000-000000000001';
  const { fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/admin_action_log') && method === 'GET') {
        return jsonResponse(
          [
            {
              id: LOG_ID,
              actor_id: ADMIN_ID,
              action: 'store.status_update',
              entity_kind: 'store',
              entity_id: S1,
              details: { status: { from: 'active', to: 'suspended' } },
              created_at: '2026-12-17T02:10:00Z',
            },
          ],
          200,
        );
      }
      return undefined;
    },
  ]);
  // count header for buildPaginatedMeta: supabase reads content-range when
  // count: 'exact' is requested — emulate a one-row total.
  const fetchWithCount = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const res = (await fetchMock(input, init)) as Response;
    const url = String((input as { url?: string })?.url ?? input);
    if (url.includes('/rest/v1/admin_action_log') && (init?.method ?? 'GET') === 'GET') {
      const headers = new Headers(res.headers);
      headers.set('content-range', '0-0/1');
      return new Response(await res.text(), { status: res.status, headers });
    }
    return res;
  }) as FetchLike;
  t.mock.method(globalThis, 'fetch', fetchWithCount);

  // unauthenticated -> 401
  const anon = await request('/api/v1/admin/action-log', 'GET');
  assert.equal(anon.status, 401);

  const res = await request('/api/v1/admin/action-log?page=1&limit=24', 'GET', undefined, nextToken());
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<Record<string, unknown>>;
    meta: { pagination?: { total?: number }; total?: number; page?: number };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 1);
  const row = body.data[0]!;
  assert.ok(row, 'the audit entry must be returned');
  assert.equal(row.id, LOG_ID);
  assert.equal(row.actorId, ADMIN_ID);
  assert.equal(row.action, 'store.status_update');
  assert.equal(row.entityKind, 'store');
  assert.equal(row.entityId, S1);
  assert.deepEqual(row.details, { status: { from: 'active', to: 'suspended' } });
  assert.equal(row.createdAt, '2026-12-17T02:10:00Z');
});

test('GET /admin/action-log rejects a malformed actorId filter', async (t) => {
  const { fetchMock } = makeMockFetch([]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request('/api/v1/admin/action-log?actorId=not-a-uuid', 'GET', undefined, nextToken());
  assert.equal(res.status, 400);
  const body = (await res.json()) as { error?: { code?: string } };
  assert.equal(body.error?.code, 'INVALID_ACTOR_ID');
});
