import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import { capMetadata } from '../lib/security.js';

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

const USER_ID = '11111111-2222-4111-8111-111111111111';
const AUTH_TOKEN = 'qa-bearer-hardening-token';
const AUTH_USER = { id: USER_ID, email: 'qa-hardening@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: USER_ID,
  email: 'qa-hardening@example.com',
  role: 'customer',
  full_name: 'QA Hardening',
  avatar_url: null,
};

function wishRow(i: number) {
  return {
    product_id: `eeeeeeee-0000-4000-8000-00000000000${i}`,
    created_at: `2026-12-06T0${i}:00:00Z`,
    products: {
      id: `eeeeeeee-0000-4000-8000-00000000000${i}`,
      slug: `wish-product-${i}`,
      title: `Wish Product ${i}`,
      store_id: 'st999999-0000-4000-8000-000000000009',
      status: 'active',
      stores: { name: 'Wish Store', slug: 'wish-store' },
    },
  };
}

test('capMetadata keeps small objects and drops oversized payloads', () => {
  assert.deepEqual(capMetadata(undefined), {});
  assert.deepEqual(capMetadata('nope'), {});
  assert.deepEqual(capMetadata([1, 2, 3]), {});
  assert.deepEqual(capMetadata({ a: 1 }), { a: 1 });
  const big = { blob: 'x'.repeat(5000) };
  const capped = capMetadata(big, 2048);
  assert.equal(capped.dropped, true);
  assert.ok(Number(capped.originalBytes) > 2048);
});

test('POST /discounts/validate is rate-limited per IP (429 with Retry-After after the burst)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (): Promise<Response> => jsonResponse([]) as Response) as FetchLike // no matching discount -> 404 from handler
  );

  const body = JSON.stringify({
    storeId: 'cccccccc-1111-4111-8111-111111111111',
    code: 'NOTAREALCODE',
    subtotalCents: 5000,
  });
  const ip = '203.0.113.77'; // unique to this test so the shared limiter store stays isolated

  let lastStatus = 0;
  let saw429 = false;
  let retryAfter = '';
  for (let i = 0; i < 25; i++) {
    const res = await app.request(
      '/api/v1/discounts/validate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body,
      },
      TEST_ENV
    );
    lastStatus = res.status;
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('Retry-After') ?? '';
      break;
    }
  }
  assert.equal(saw429, true, 'expected a 429 once the 20/min burst is exceeded');
  assert.equal(lastStatus, 429);
  assert.notEqual(retryAfter, '', '429 must carry a Retry-After header');
});

test('GET /me/wishlist clamps results via ?limit instead of an unbounded query', async (t) => {
  const rows = [wishRow(1), wishRow(2), wishRow(3)];
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/wishlists')) {
        const limit = Number(u.searchParams.get('limit') ?? '100');
        return jsonResponse(rows.slice(0, Number.isFinite(limit) ? limit : rows.length));
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/me/wishlist?limit=2',
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as { ok: boolean; data: { products: { slug: string }[] } };
  assert.equal(json.ok, true);
  assert.equal(json.data.products.length, 2, 'limit=2 must flow into the DB query');
  assert.equal(json.data.products[0]!.slug, 'wish-product-1');
});

test('POST /analytics/events drops oversized metadata payloads', async (t) => {
  let storedMetadata: unknown = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/store_analytics_events')) {
        // supabase-js sends a single row object (not an array) for insert({...})
        const parsed = JSON.parse(init?.body ?? '{}') as { metadata?: unknown };
        const row = Array.isArray(parsed) ? (parsed[0] ?? {}) : parsed;
        storedMetadata = row.metadata ?? null;
        return jsonResponse([], 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/analytics/events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: 'cccccccc-2222-4111-8111-111111111111',
        eventType: 'page_view',
        sessionId: 'sess-hardening-1',
        path: '/product/x',
        metadata: { blob: 'y'.repeat(10_000) },
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 201);
  const stored = storedMetadata as { dropped?: boolean; originalBytes?: number } | null;
  assert.ok(stored, 'insert row must have been captured');
  assert.equal(stored!.dropped, true, 'oversized metadata must be replaced with the drop marker');
  assert.ok(Number(stored!.originalBytes) > 2048);
});

test('POST /analytics/events records contact_click with its typed channel metadata', async (t) => {
  let storedRow: unknown = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/store_analytics_events')) {
        const parsed = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        storedRow = Array.isArray(parsed) ? (parsed[0] ?? {}) : parsed;
        return jsonResponse([], 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  // Social tap: channel + platform tag both ride in metadata (2025 migration).
  const social = await app.request(
    '/api/v1/analytics/events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: 'cccccccc-2222-4111-8111-111111111111',
        eventType: 'contact_click',
        sessionId: 'sess-contact-1',
        path: '/store/atelier-kuro',
        metadata: { channel: 'social', platform: 'instagram' },
      }),
    },
    TEST_ENV
  );
  assert.equal(social.status, 201);
  const socialRow = storedRow as { event_type?: unknown; metadata?: Record<string, unknown> } | null;
  assert.ok(socialRow, 'insert row must have been captured');
  assert.equal(socialRow!.event_type, 'contact_click');
  assert.deepEqual(socialRow!.metadata, { channel: 'social', platform: 'instagram' });

  // WhatsApp tap: channel-only metadata (no fabricated platform key).
  let whatsappMetadata: unknown = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/store_analytics_events')) {
        const parsed = JSON.parse(init?.body ?? '{}') as { metadata?: unknown };
        whatsappMetadata = (Array.isArray(parsed) ? parsed[0] : parsed).metadata ?? null;
        return jsonResponse([], 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );
  const whatsapp = await app.request(
    '/api/v1/analytics/events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: 'cccccccc-2222-4111-8111-111111111111',
        eventType: 'contact_click',
        sessionId: 'sess-contact-2',
        metadata: { channel: 'whatsapp' },
      }),
    },
    TEST_ENV
  );
  assert.equal(whatsapp.status, 201);
  assert.deepEqual(whatsappMetadata, { channel: 'whatsapp' });
});

test('POST /analytics/events keeps the event enum explicit (unknown types still 400)', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      return url.includes('/rest/v1/store_analytics_events')
        ? jsonResponse([], 201)
        : jsonResponse([], 404);
    }) as FetchLike
  );

  for (const bad of ['contact', 'whatsapp_click', 'CONTACT_CLICK', 'chat', '']) {
    const res = await app.request(
      '/api/v1/analytics/events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: 'cccccccc-2222-4111-8111-111111111111',
          eventType: bad,
          sessionId: 'sess-contact-bad',
        }),
      },
      TEST_ENV
    );
    assert.equal(res.status, 400, `eventType=${JSON.stringify(bad)} must be rejected`);
    const json = (await res.json()) as { error?: { code?: string } };
    assert.equal(json.error?.code, 'VALIDATION_ERROR');
  }
});
