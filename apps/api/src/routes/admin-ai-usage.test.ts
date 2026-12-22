import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import { MemoryAISpendLedger, resetMemoryAISpendLedger } from '../lib/ai/spend.js';

// ---------------------------------------------------------------------------
// GET /admin/ai-usage — AI-04 observability half (Charter 9.7/9.8).
//
// Contract: super-admin only; exposes the UTC-day ledger the breaker
// enforces (tokensUsed, budget ladder, per-surface split); the ledger
// reports a degraded view instead of 500ing when the ledger backend fails.
// TEST_ENV has no RATE_LIMIT_DO binding, so both the endpoint and the
// seeded fixture share the per-process MemoryAISpendLedger.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

const ADMIN_ID = '99999999-1111-4111-8111-222222222222';
// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process (same discipline as admin-overview.test.ts).
const AUTH_TOKEN = 'qa-bearer-ai-usage-super-1';
const AUTH_TOKEN_FORBIDDEN = 'qa-bearer-ai-usage-seller-0';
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

test('GET /admin/ai-usage rejects non-super-admin profiles with 403', async (t) => {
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
    '/api/v1/admin/ai-usage',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN_FORBIDDEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 403);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'FORBIDDEN');
});

test('GET /admin/ai-usage reports the daily ledger, budget ladder and route split', async (t) => {
  resetMemoryAISpendLedger();
  const ledger = new MemoryAISpendLedger();
  await ledger.record(1200, 'platform-ai');
  await ledger.record(300, 'store-chat');
  await ledger.record(80, 'seller-ai');

  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/ai-usage',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      day: string;
      tokensUsed: number;
      budget: number;
      softBudget: number;
      breakerState: string;
      ledgerDegraded: boolean;
      byRoute: Record<string, number>;
    };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.tokensUsed, 1580);
  assert.equal(json.data.budget, 2_000_000, 'wrangler default budget applies when env var unset in tests');
  assert.equal(json.data.softBudget, 1_600_000);
  assert.equal(json.data.breakerState, 'normal');
  assert.equal(json.data.ledgerDegraded, false);
  assert.deepEqual(json.data.byRoute, { 'platform-ai': 1200, 'store-chat': 300, 'seller-ai': 80 });
  assert.match(json.data.day, /^\d{4}-\d{2}-\d{2}$/);
  resetMemoryAISpendLedger();
});

test('GET /admin/ai-usage flips breakerState once the seeded spend crosses the budget', async (t) => {
  resetMemoryAISpendLedger();
  const ledger = new MemoryAISpendLedger();
  await ledger.record(2_000_000, 'platform-ai');

  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (url.includes('/rest/v1/profiles')) return jsonResponse(ADMIN_PROFILE);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/admin/ai-usage',
    { headers: { Authorization: `Bearer qa-bearer-ai-usage-super-2` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { data: { tokensUsed: number; breakerState: string } };
  assert.equal(json.data.tokensUsed, 2_000_000);
  assert.equal(json.data.breakerState, 'exhausted');
  resetMemoryAISpendLedger();
});
