import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// GET /admin/overview/trends + GET /admin/overview/export.csv — date-range
// daily series (migration 2015 admin_overview_daily).
//
// Both endpoints read the SAME locked SQL aggregate (EXECUTE restricted to
// service_role, PUBLIC/anon/authenticated revoked at creation per the 2008
// discipline), so the numbers on screen and in the exported file are one and
// the same series. These tests pin: super-admin-only access, the closed
// 7/30/90 preset set (with the 30-day default), the RPC -> DTO mapping
// (bigint-as-string tolerance), and the CSV document shape.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

const ADMIN_ID = '99999999-2222-4222-8222-222222222222';
// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process, so a shared token would leak a role across tests.
const AUTH_TOKEN = 'qa-bearer-trends-super-1';
const AUTH_TOKEN_FORBIDDEN = 'qa-bearer-trends-seller-0';
const AUTH_TOKEN_BAD_DAYS = 'qa-bearer-trends-super-baddays-2';
const AUTH_TOKEN_RPC_FAIL = 'qa-bearer-trends-rpc-3';
const AUTH_TOKEN_CSV = 'qa-bearer-trends-super-csv-4';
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

function rpcErrorResponse(): Response {
  return new Response(
    JSON.stringify({
      code: '42883',
      details: null,
      hint: null,
      message: 'function public.admin_overview_daily(integer) does not exist',
    }),
    { status: 404, headers: { 'Content-Type': 'application/json' } }
  );
}

const SERIES_ROWS = [
  { day: '2026-12-14', orders: '2', gmv_cents: '15300', new_users: '1', new_stores: '0' },
  { day: '2026-12-15', orders: 5, gmv_cents: '0', new_users: '3', new_stores: 1 },
  { day: '2026-12-16', orders: '1', gmv_cents: 499900, new_users: 0, new_stores: '0' },
];

/** Standard mock: auth resolves to a super-admin profile unless the test's
 *  token says otherwise; the rpc call is answered with SERIES_ROWS. */
function mockSuperAdminFetch(t: { mock: { method: (o: unknown, k: string, f: unknown) => void } }, rpcResponse: () => Response) {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, _init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      if (p.includes('/rpc/admin_overview_daily')) return rpcResponse();
      return jsonResponse([], 404);
    }) as FetchLike
  );
}

test('GET /admin/overview/trends rejects non-super-admin profiles with 403', async (t) => {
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
    '/api/v1/admin/overview/trends',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_FORBIDDEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 403);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'FORBIDDEN');
});

test('GET /admin/overview/trends rejects days outside the 7/30/90 preset set with 400', async (t) => {
  mockSuperAdminFetch(t, () => jsonResponse([]));

  const res = await app.request(
    '/api/v1/admin/overview/trends?days=8',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_BAD_DAYS}` } },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'VALIDATION_ERROR');
});

test('GET /admin/overview/trends maps the rpc series and defaults to 30 days', async (t) => {
  let rpcBody: Record<string, unknown> | null = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      if (p.includes('/rpc/admin_overview_daily')) {
        const bodyText = String((init as { body?: unknown })?.body ?? '');
        rpcBody = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null;
        return jsonResponse(SERIES_ROWS);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  // No ?days= on purpose: the preset default must be 30.
  const res = await app.request(
    '/api/v1/admin/overview/trends',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { days: number; series: { day: string; orders: number; gmvCents: number; newUsers: number; newStores: number }[] };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.days, 30);

  // Exactly one rpc call, and the default was actually forwarded to the SQL
  // function.
  assert.deepEqual(rpcBody, { p_days: 30 });

  // bigint-as-string tolerance: every figure arrives as a real number, and
  // snake_case rpc columns map to the camelCase DTO.
  assert.deepEqual(json.data.series, [
    { day: '2026-12-14', orders: 2, gmvCents: 15300, newUsers: 1, newStores: 0 },
    { day: '2026-12-15', orders: 5, gmvCents: 0, newUsers: 3, newStores: 1 },
    { day: '2026-12-16', orders: 1, gmvCents: 499900, newUsers: 0, newStores: 0 },
  ]);
});

test('GET /admin/overview/trends accepts the 90-day preset', async (t) => {
  let rpcBody: Record<string, unknown> | null = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      if (p.includes('/rpc/admin_overview_daily')) {
        const bodyText = String((init as { body?: unknown })?.body ?? '');
        rpcBody = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null;
        return jsonResponse([]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/overview/trends?days=90',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; data: { days: number; series: unknown[] } };
  assert.equal(json.data.days, 90);
  assert.deepEqual(json.data.series, []);
  assert.deepEqual(rpcBody, { p_days: 90 });
});

test('GET /admin/overview/trends surfaces DB_ERROR when the rpc is missing', async (t) => {
  mockSuperAdminFetch(t, rpcErrorResponse);

  const res = await app.request(
    '/api/v1/admin/overview/trends',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_RPC_FAIL}` } },
    TEST_ENV
  );
  assert.equal(res.status, 500);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'DB_ERROR');
});

test('GET /admin/overview/export.csv returns an attachment with the exact series', async (t) => {
  mockSuperAdminFetch(t, () => jsonResponse(SERIES_ROWS));

  const res = await app.request(
    '/api/v1/admin/overview/export.csv?days=7',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_CSV}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/csv/);
  assert.match(
    res.headers.get('content-disposition') ?? '',
    /attachment; filename="admin-overview-last-7-days\.csv"/
  );

  const body = await res.text();
  const lines = body.trimEnd().split('\n');
  const headerLine = lines[0] ?? '';
  assert.deepEqual(headerLine.split(','), ['day', 'orders', 'gmv_cents', 'new_users', 'new_stores']);
  assert.equal(lines.length, 4, 'header + one row per rpc day');
  assert.equal(lines[1] ?? '', '2026-12-14,2,15300,1,0');
  assert.equal(lines[2] ?? '', '2026-12-15,5,0,3,1');
  assert.equal(lines[3] ?? '', '2026-12-16,1,499900,0,0');
});

test('GET /admin/overview/export.csv rejects non-super-admin profiles with 403', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({ ...ADMIN_PROFILE, role: 'customer' });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/overview/export.csv',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_FORBIDDEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 403);
});
