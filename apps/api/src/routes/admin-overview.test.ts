import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// GET /admin/overview — exact-scale aggregates.
//
// The overview used to fetch up to 1000 store rows and 5000 order rows and
// aggregate them inside the Worker, silently truncating activeStores,
// suspendedStores and totalGmvCents past those caps. The rewrite uses
// head:true exact counts everywhere plus the admin_gmv_cents() SQL aggregate
// (migration 2007). These tests pin the new contract: every figure must come
// from a HEAD count or the RPC — never from shipped rows.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

const ADMIN_ID = '99999999-1111-4111-8111-111111111111';
// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process, so a shared token would leak test 1's 'seller' role into
// the later tests as a 403.
const AUTH_TOKEN = 'qa-bearer-overview-super-1';
const AUTH_TOKEN_FORBIDDEN = 'qa-bearer-overview-seller-0';
const AUTH_TOKEN_RPC_FAIL = 'qa-bearer-overview-rpcfail-2';
const AUTH_USER = { id: ADMIN_ID, email: 'super-admin@example.com', user_metadata: {} };
const ADMIN_PROFILE = {
  id: ADMIN_ID,
  email: 'super-admin@example.com',
  role: 'super_admin',
  full_name: 'QA Super Admin',
  avatar_url: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** PostgREST answers head:true count queries with an empty body and the total
 *  in the content-range header; postgrest-js parses count from there. */
function countResponse(total: number): Response {
  return new Response(null, {
    status: 200,
    headers: { 'Content-Range': `*/${total}` },
  });
}

function rpcErrorResponse(): Response {
  return new Response(
    JSON.stringify({
      code: '42883',
      details: null,
      hint: null,
      message: 'function public.admin_gmv_cents() does not exist',
    }),
    { status: 404, headers: { 'Content-Type': 'application/json' } }
  );
}

test('GET /admin/overview rejects non-super-admin profiles with 403', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({ ...ADMIN_PROFILE, role: 'seller' });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/overview',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_FORBIDDEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 403);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'FORBIDDEN');
});

test('GET /admin/overview returns exact aggregates from head counts + GMV rpc', async (t) => {
  const calls: { method: string; url: string }[] = [];

  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String(
        (init as { method?: string } | undefined)?.method ??
          (input as { method?: string })?.method ??
          'GET'
      );
      calls.push({ method, url });

      const u = new URL(url);
      const p = u.pathname;

      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);

      if (method === 'HEAD') {
        // head:true exact-count query: answer with the Content-Range total
        if (p.includes('/rest/v1/profiles')) return countResponse(1234);
        if (p.includes('/rest/v1/stores')) {
          const status = u.searchParams.get('status');
          if (status === 'eq.active') return countResponse(310);
          if (status === 'eq.suspended') return countResponse(12);
          return countResponse(350);
        }
        if (p.includes('/rest/v1/orders')) return countResponse(5230);
        if (p.includes('/rest/v1/product_reviews')) return countResponse(7);
        if (p.includes('/rest/v1/store_reviews')) return countResponse(3);
        if (p.includes('/rest/v1/product_qna')) return countResponse(5);
        return countResponse(0);
      }

      if (p.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      if (p.includes('/rpc/admin_gmv_cents')) return jsonResponse(1234567890);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/overview',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; data: Record<string, number> };
  assert.equal(json.ok, true);

  assert.equal(json.data.totalUsers, 1234);
  assert.equal(json.data.totalStores, 350);
  assert.equal(json.data.activeStores, 310);
  assert.equal(json.data.suspendedStoresCount, 12);
  assert.equal(json.data.totalOrders, 5230);
  assert.equal(json.data.totalGmvCents, 1234567890);
  assert.equal(json.data.flaggedProductReviewsCount, 7);
  assert.equal(json.data.flaggedStoreReviewsCount, 3);
  assert.equal(json.data.flaggedReviewsCount, 10);
  assert.equal(json.data.flaggedQnaCount, 5);

  // GMV comes from the SQL aggregate (migration 2007), called exactly once.
  const rpcCalls = calls.filter((c) => c.url.includes('/rpc/admin_gmv_cents'));
  assert.equal(rpcCalls.length, 1);

  // No row shipping: every table query is a HEAD exact-count with a projected
  // id column — the old implementation shipped select=status / select=total_cents
  // rows with limit(1000)/limit(5000).
  const restCalls = calls.filter((c) => c.url.includes('/rest/v1/'));
  assert.ok(restCalls.length >= 8, 'all counts + profile lookup happened');
  assert.ok(
    restCalls.every((c) => !c.url.includes('select=status') && !c.url.includes('select=total_cents')),
    'no overview figure may be derived from shipped rows'
  );
  const tableHeadCalls = restCalls.filter((c) => c.method === 'HEAD');
  assert.equal(tableHeadCalls.length, 8, '8 head:true count queries (profiles, stores x3, orders, flagged x3)');
});

test('GET /admin/overview surfaces DB_ERROR when the GMV rpc is missing', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = String(
        (init as { method?: string } | undefined)?.method ??
          (input as { method?: string })?.method ??
          'GET'
      );
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (method === 'HEAD') return countResponse(1);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      if (p.includes('/rpc/admin_gmv_cents')) return rpcErrorResponse();
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/overview',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_RPC_FAIL}` } },
    TEST_ENV
  );
  assert.equal(res.status, 500);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'DB_ERROR');
});
