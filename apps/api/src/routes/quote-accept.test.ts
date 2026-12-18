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

const BUYER_ID = 'aaaa2222-0000-4000-8000-000000000001';
const OTHER_ID = 'aaaa2222-0000-4000-8000-000000000002';
const OWNER_ID = 'aaaa2222-0000-4000-8000-000000000003';
const S1 = 'cccc2222-0000-4000-8000-000000000001';
const Q1 = 'dddd2222-0000-4000-8000-000000000001';

// Distinct token per test: requestContext caches auth lookups for ~30s per
// token in-process (same discipline as admin-audit.test.ts).
let tokenSeq = 0;
function nextToken() {
  tokenSeq += 1;
  return `qa-bearer-quoteaccept-${tokenSeq}`;
}

interface CapturedWrite {
  url: string;
  method: string;
  body?: string;
}

/**
 * Fetch mock for the buyer session: requireAuth resolves through
 * /auth/v1/user; quote_requests reads/writes and the store owner lookup
 * route through per-test handlers; notifications inserts are captured so
 * tests can assert the seller actually gets told about the acceptance.
 */
function makeMockFetch(
  handlers: Array<(url: string, method: string, init?: { method?: string; body?: string }) => Response | undefined>,
) {
  const captured: CapturedWrite[] = [];
  const fetchMock = (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
    const url = String((input as { url?: string })?.url ?? input);
    const method = init?.method ?? (input as { method?: string })?.method ?? 'GET';
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({ id: BUYER_ID, email: 'buyer@example.com', user_metadata: {} });
    }
    if (url.includes('/rest/v1/notifications') && method === 'POST') {
      captured.push({ url: decodeURIComponent(url), method, body: init?.body });
      return jsonResponse({}, 201);
    }
    for (const h of handlers) {
      const res = h(url, method, init);
      if (res) return res;
    }
    return jsonResponse([], 404);
  }) as FetchLike;
  return { captured, fetchMock };
}

function quoteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: Q1,
    store_id: S1,
    customer_id: BUYER_ID,
    quantity: 20,
    quoted_unit_cents: 1500,
    status: 'quoted',
    ...overrides,
  };
}

async function request(token: string, quoteId = Q1) {
  return app.request(
    `/api/v1/quotes/${quoteId}/accept`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    },
    TEST_ENV
  );
}

test('POST /quotes/:id/accept requires authentication', async () => {
  const res = await app.request(`/api/v1/quotes/${Q1}/accept`, { method: 'POST' }, TEST_ENV);
  assert.equal(res.status, 401);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'UNAUTHORIZED');
});

test('POST /quotes/:id/accept rejects malformed quote IDs with 400 (behind auth)', async (t) => {
  const { fetchMock } = makeMockFetch([]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken(), 'not-a-uuid');
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'INVALID_ID');
});

test('POST /quotes/:id/accept returns 404 when the quote belongs to another buyer', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow({ customer_id: OTHER_ID }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 404);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'QUOTE_NOT_FOUND');
});

test('POST /quotes/:id/accept returns 404 when the quote does not exist', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests')) return jsonResponse(null);
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 404);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_FOUND');
});

test('POST /quotes/:id/accept refuses a quote the seller has not priced', async (t) => {
  // `requested` status — no seller offer exists to accept.
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests')) {
        return jsonResponse(quoteRow({ status: 'requested', quoted_unit_cents: null }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_OPEN');
});

test('POST /quotes/:id/accept refuses a prose-only quote with no unit price', async (t) => {
  // `quoted` but quoted_unit_cents missing/zero — terms exist only as prose.
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests')) {
        return jsonResponse(quoteRow({ quoted_unit_cents: 0 }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_OPEN');
});

test('POST /quotes/:id/accept refuses double acceptance with a distinct code', async (t) => {
  const { fetchMock } = makeMockFetch([
    (url) => {
      if (url.includes('/rest/v1/quote_requests')) {
        return jsonResponse(quoteRow({ status: 'accepted' }));
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_ALREADY_ACCEPTED');
});

test('POST /quotes/:id/accept flips status atomically and notifies the store owner', async (t) => {
  const { captured, fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow());
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        // The atomic guard: the UPDATE carries .eq(status, quoted) and
        // returns the updated row.
        const patchUrl = decodeURIComponent(url);
        assert.ok(patchUrl.includes('status=eq.quoted'), 'PATCH must be guarded by status=eq.quoted');
        assert.ok(patchUrl.includes(`customer_id=eq.${BUYER_ID}`), 'PATCH must be scoped to the caller');
        return jsonResponse(quoteRow({ status: 'accepted' }));
      }
      if (url.includes('/rest/v1/stores') && method === 'GET') {
        return jsonResponse({ id: S1, owner_id: OWNER_ID });
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; data: { quote: { status: string } } };
  assert.equal(json.ok, true);
  assert.equal(json.data.quote.status, 'accepted');

  const note = captured.find((c) => c.url.includes('/rest/v1/notifications'));
  assert.ok(note, 'the store owner must be notified');
  const row = JSON.parse(note.body ?? '{}') as Record<string, unknown>;
  assert.equal(row.type, 'quote_accepted');
  assert.equal(row.user_id, OWNER_ID);
  assert.equal(row.store_id, S1);
  assert.ok(String(row.link).includes('/seller?storeId='));
});

test('POST /quotes/:id/accept surfaces 409 when the quote changed between read and write', async (t) => {
  // Race: the pre-read sees `quoted`, but the guarded PATCH matches nothing
  // (seller declined it in between) — the DB row decides, response is 409.
  const { fetchMock } = makeMockFetch([
    (url, method) => {
      if (url.includes('/rest/v1/quote_requests') && method === 'GET') {
        return jsonResponse(quoteRow());
      }
      if (url.includes('/rest/v1/quote_requests') && method === 'PATCH') {
        return jsonResponse(null);
      }
      return undefined;
    },
  ]);
  t.mock.method(globalThis, 'fetch', fetchMock);
  const res = await request(nextToken());
  assert.equal(res.status, 409);
  const json = (await res.json()) as { error: { code: string } };
  assert.equal(json.error.code, 'QUOTE_NOT_OPEN');
});
