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

const SUGGEST_PRODUCTS = [
  {
    id: 'cccccccc-0000-4000-8000-000000000001',
    slug: 'wireless-headphones-pro',
    title: 'ANC Studio Wireless Headphones',
    brand: 'ANC Studio',
    price_cents: 24900,
    images: ['https://cdn.example.test/headphones.jpg'],
    sales_count: 200,
    stores: { name: 'Audio Loft', slug: 'audio-loft' },
  },
  {
    id: 'cccccccc-0000-4000-8000-000000000002',
    slug: 'budget-buds',
    title: 'Travel Buds',
    brand: 'ANC Studio',
    price_cents: 4900,
    images: [],
    sales_count: 20,
    stores: { name: 'Audio Loft', slug: 'audio-loft' },
  },
];

const SUGGEST_STORES = [
  {
    id: 'dddddddd-0000-4000-8000-000000000001',
    slug: 'audio-loft',
    name: 'Audio Loft',
    tagline: 'Studio-grade audio gear',
    logo_url: 'https://cdn.example.test/logo.png',
    product_count: 12,
  },
];

test('GET /api/v1/search/suggest rejects a missing query with 400', async () => {
  const res = await app.request('/api/v1/search/suggest', {}, TEST_ENV);
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'INVALID_QUERY');
});

test('GET /api/v1/search/suggest rejects a 1-character query with 400', async () => {
  const res = await app.request('/api/v1/search/suggest?q=w', {}, TEST_ENV);
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'INVALID_QUERY');
});

test('GET /api/v1/search/suggest returns lean product and store suggestions', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/rest/v1/products')) return jsonResponse(SUGGEST_PRODUCTS);
      if (p.includes('/rest/v1/stores')) return jsonResponse(SUGGEST_STORES);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/search/suggest?q=headphones&limit=5', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      products: Record<string, unknown>[];
      stores: Record<string, unknown>[];
      meta: { q: string; productCount: number; storeCount: number };
    };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.meta.productCount, 2);
  assert.equal(json.data.meta.storeCount, 1);
  assert.equal(json.data.meta.q, 'headphones');

  // lean product projection: has the fields a dropdown needs, no heavy payload
  assert.equal(json.data.products.length, 2);
  assert.equal(json.data.stores.length, 1);
  const first = json.data.products[0]!;
  assert.equal(first.id, 'cccccccc-0000-4000-8000-000000000001');
  assert.equal(first.slug, 'wireless-headphones-pro');
  assert.equal(first.image, 'https://cdn.example.test/headphones.jpg');
  assert.equal(first.storeSlug, 'audio-loft');
  assert.ok(!('description' in first), 'autocomplete projection must not carry descriptions');
  assert.ok(!('specs' in first), 'autocomplete projection must not carry specs');

  const store = json.data.stores[0]!;
  assert.equal(store.slug, 'audio-loft');
  assert.equal(store.productCount, 12);
  assert.equal(store.logoUrl, 'https://cdn.example.test/logo.png');
});

test('GET /api/v1/search/suggest falls back to trigram rows when exact passes are empty', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      // Exact passes find nothing (the typo case).
      if (p.includes('/rest/v1/products')) return jsonResponse([]);
      if (p.includes('/rest/v1/stores')) return jsonResponse([]);
      // The trigram fallback RPC (migration 2011) returns the intended row.
      if (p.includes('/rest/v1/rpc/suggest_trgm_fallback')) {
        return jsonResponse([
          {
            kind: 'product',
            id: 'cccccccc-0000-4000-8000-000000000001',
            slug: 'wireless-headphones-pro',
            title: 'ANC Studio Wireless Headphones',
            brand: 'ANC Studio',
            price_cents: 24900,
            image: 'https://cdn.example.test/headphones.jpg',
            store_name: 'Audio Loft',
            store_slug: 'audio-loft',
            sales_count: 200,
          },
          {
            kind: 'store',
            id: 'dddddddd-0000-4000-8000-000000000001',
            slug: 'audio-loft',
            title: 'Audio Loft',
            brand: 'Studio-grade audio gear',
            image: 'https://cdn.example.test/logo.png',
            store_name: 'Audio Loft',
            store_slug: 'audio-loft',
            sales_count: 40,
          },
        ]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/search/suggest?q=hedphones&limit=5', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      products: Record<string, unknown>[];
      stores: Record<string, unknown>[];
      meta: { q: string; productCount: number; storeCount: number };
    };
  };
  assert.equal(json.ok, true);
  // A single-character typo still surfaces the intended product and store.
  assert.equal(json.data.meta.productCount, 1);
  assert.equal(json.data.meta.storeCount, 1);
  const product = json.data.products[0]!;
  assert.equal(product.slug, 'wireless-headphones-pro');
  assert.equal(product.image, 'https://cdn.example.test/headphones.jpg');
  assert.equal(product.storeSlug, 'audio-loft');
  const store = json.data.stores[0]!;
  assert.equal(store.slug, 'audio-loft');
  assert.equal(store.logoUrl, 'https://cdn.example.test/logo.png');
});

test('GET /api/v1/search/suggest stays honest when the trigram RPC also fails', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/rest/v1/products')) return jsonResponse([]);
      if (p.includes('/rest/v1/stores')) return jsonResponse([]);
      if (p.includes('/rest/v1/rpc/suggest_trgm_fallback')) return jsonResponse([], 500);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/search/suggest?q=hedphones&limit=5', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { products: unknown[]; stores: unknown[]; meta: { productCount: number } };
  };
  assert.equal(json.ok, true);
  // Degrades to the honest empty result — never a 500.
  assert.equal(json.data.products.length, 0);
  assert.equal(json.data.stores.length, 0);
  assert.equal(json.data.meta.productCount, 0);
});
