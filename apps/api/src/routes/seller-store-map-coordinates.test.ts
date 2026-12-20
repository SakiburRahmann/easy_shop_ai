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

function storeRow() {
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
    status: 'active',
    is_featured: false,
    rating_avg: 0,
    rating_count: 0,
    follower_count: 0,
    created_at: new Date().toISOString(),
  };
}

/**
 * Mocks the auth/profile/store reads for an owner session and records every
 * PATCH the handler issues against stores.
 */
function mockOwnerFetch(captured: CapturedCall[]) {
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
      return jsonResponse(storeRow());
    }
    if (url.includes('/rest/v1/stores') && method === 'PATCH') {
      captured.push({ url, method, body: init?.body });
      return jsonResponse({ ...storeRow(), ...(init?.body ? JSON.parse(init.body) : {}) });
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

async function patchStore(payload: Record<string, unknown>, captured: CapturedCall[]) {
  (globalThis as { fetch?: unknown }).fetch = mockOwnerFetch(captured);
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

test('PATCH /seller/stores/:id persists the map pin and responds with the mapped DTO (migration 2024)', async () => {
  const captured: CapturedCall[] = [];
  const res = await patchStore({ addressLat: 23.810332, addressLng: 90.412518 }, captured);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: Record<string, unknown> };
  // The route responds with the mapped StoreDTO (camelCase), not the wire row.
  assert.equal(body.data.addressLat, 23.810332);
  assert.equal(body.data.addressLng, 90.412518);

  assert.equal(captured.length, 1, 'exactly one stores PATCH');
  const stored = JSON.parse(captured[0]?.body ?? '{}') as Record<string, unknown>;
  assert.equal(stored.address_lat, 23.810332);
  assert.equal(stored.address_lng, 90.412518);
});

test('PATCH /seller/stores/:id clears the map pin with explicit nulls (honest absence)', async () => {
  const captured: CapturedCall[] = [];
  const res = await patchStore({ addressLat: null, addressLng: null }, captured);
  assert.equal(res.status, 200);
  const stored = JSON.parse(captured[0]?.body ?? '{}') as Record<string, unknown>;
  assert.equal(stored.address_lat, null);
  assert.equal(stored.address_lng, null);
});

test('PATCH /seller/stores/:id rejects coordinates outside WGS-84 bounds', async () => {
  const captured: CapturedCall[] = [];
  const badPayloads: Array<Record<string, unknown>> = [
    { addressLat: 95, addressLng: 90 },
    { addressLat: -95, addressLng: 0 },
    { addressLat: 23, addressLng: -181 },
    { addressLat: 23, addressLng: 181 },
    { addressLat: 'not-a-number', addressLng: 90 },
  ];
  for (const payload of badPayloads) {
    const res = await patchStore(payload, captured);
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(payload)}`);
  }
  assert.equal(captured.length, 0, 'no store row was written for any invalid payload');
});

test('mapStoreRow maps the pin columns defensively (missing/junk degrade to null)', async () => {
  const { mapStoreRow } = await import('../lib/mappers.js');
  const base = storeRow();
  const withPin = mapStoreRow({ ...base, address_lat: 23.810332, address_lng: 90.412518 });
  assert.equal(withPin.addressLat, 23.810332);
  assert.equal(withPin.addressLng, 90.412518);
  const junk = mapStoreRow({ ...base, address_lat: 'north', address_lng: 'east' });
  assert.equal(junk.addressLat, null, 'non-numeric stored latitude degrades to null');
  assert.equal(junk.addressLng, null);
  const empty = mapStoreRow({ ...base });
  assert.equal(empty.addressLat, null);
  assert.equal(empty.addressLng, null);
});
