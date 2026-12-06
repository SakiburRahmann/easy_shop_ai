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

function mockProducts(t: import('node:test').TestContext, rows: Record<string, unknown>[]) {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/products')) return jsonResponse(rows);
      return jsonResponse([], 404);
    }) as FetchLike
  );
}

test('GET /api/v1/products/facets aggregates category/brand/price-bucket counts', async (t) => {
  mockProducts(t, [
    { category_id: 'cat-electronics', subcategory_id: 'sub-audio', brand: 'SonicLabs', price_cents: 1999 },
    { category_id: 'cat-electronics', subcategory_id: 'sub-audio', brand: 'SonicLabs', price_cents: 4999 },
    { category_id: 'cat-electronics', subcategory_id: 'sub-accessories', brand: 'KiteCo', price_cents: 7500 },
    { category_id: 'cat-fashion', subcategory_id: 'sub-apparel', brand: 'KiteCo', price_cents: 12000 },
    { category_id: 'cat-fashion', subcategory_id: 'sub-apparel', brand: 'Atelier Nine', price_cents: 29999 },
    { category_id: 'cat-fashion', subcategory_id: 'sub-apparel', brand: '', price_cents: 25000 },
  ]);

  const res = await app.request('/api/v1/products/facets', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: {
      categories: Record<string, number>;
      subcategories: Record<string, number>;
      brands: { brand: string; count: number }[];
      priceBuckets: { label: string; count: number }[];
      meta: { totalScanned: number; capped: boolean };
    };
  };
  assert.equal(json.ok, true);
  assert.deepEqual(json.data.categories, { 'cat-electronics': 3, 'cat-fashion': 3 });
  assert.deepEqual(json.data.subcategories, { 'sub-audio': 2, 'sub-accessories': 1, 'sub-apparel': 3 });
  // top brand first: KiteCo (2) > SonicLabs (2, alphabetical tiebreak) > Atelier Nine (1)
  assert.equal(json.data.brands.length, 3);
  assert.equal(json.data.brands[0]!.brand, 'KiteCo');
  assert.equal(json.data.brands[0]!.count, 2);
  // buckets: <25 -> 1, 25-50 -> 1, 50-100 -> 1, 100-250 -> 1, 250+ -> 2
  const counts = Object.fromEntries(json.data.priceBuckets.map((b) => [b.label, b.count]));
  assert.equal(counts['under_$25'], 1);
  assert.equal(counts['$25_to_$50'], 1);
  assert.equal(counts['$50_to_$100'], 1);
  assert.equal(counts['$100_to_$250'], 1);
  assert.equal(counts['$250_and_up'], 2);
  assert.equal(json.data.meta.totalScanned, 6);
  assert.equal(json.data.meta.capped, false);
});

test('GET /api/v1/products/facets returns a valid empty shape with no matches', async (t) => {
  mockProducts(t, []);

  const res = await app.request('/api/v1/products/facets?q=nonexistent-gizmo', {}, TEST_ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { categories: Record<string, number>; brands: unknown[]; priceBuckets: { count: number }[]; meta: { totalScanned: number } };
  };
  assert.equal(json.ok, true);
  assert.deepEqual(json.data.categories, {});
  assert.deepEqual(json.data.brands, []);
  assert.ok(json.data.priceBuckets.every((b) => b.count === 0));
  assert.equal(json.data.meta.totalScanned, 0);
});

test('GET /api/v1/products/facets respects search + filter query params', async (t) => {
  let capturedUrl = '';
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/products')) {
        capturedUrl = decodeURIComponent(url);
        return jsonResponse([{ category_id: 'cat-x', subcategory_id: 'sub-x', brand: 'B', price_cents: 100 }]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    '/api/v1/products/facets?q=headphones&fulfillmentType=digital&minPriceCents=100&minRating=4',
    {},
    TEST_ENV
  );
  assert.equal(res.status, 200);
  // the non-category filters must reach the DB query
  assert.ok(capturedUrl.includes('title.ilike.%headphones%'), 'q -> ilike filter');
  assert.ok(capturedUrl.includes('fulfillment_type=eq.digital'), 'fulfillmentType filter');
  assert.ok(capturedUrl.includes('price_cents=gte.100'), 'minPriceCents filter');
  assert.ok(capturedUrl.includes('rating_avg=gte.4'), 'minRating filter');
  // category filters are NOT applied (facet semantics); the select clause does
  // contain "category_id," so assert on the filter form specifically
  assert.ok(!capturedUrl.includes('category_id=eq'), 'category filter must not be applied');
  assert.ok(!capturedUrl.includes('subcategory_id=eq'), 'subcategory filter must not be applied');
});

test('GET /api/v1/products forwards brand filter and exposes storeCurrency', async (t) => {
  let capturedBrandParam: string | null = null;
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/products')) {
        capturedBrandParam = new URL(url).searchParams.get('brand');
        return jsonResponse([
          {
            id: '22222222-2222-4222-8222-222222222201',
            store_id: '11111111-1111-4111-8111-111111111101',
            slug: 'kuro-coat',
            title: 'Atelier Overcoat',
            brand: 'Atelier Kuro',
            fulfillment_type: 'physical',
            category_id: 'fashion-apparel',
            subcategory_id: 'clothing-store',
            price_cents: 18000,
            stock_qty: 5,
            track_inventory: true,
            status: 'active',
            stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', currency: 'GBP' },
          },
        ]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/products?brand=Atelier+Kuro', {}, TEST_ENV);
  assert.equal(res.status, 200);
  assert.equal(capturedBrandParam, 'ilike.Atelier Kuro', 'brand ilike filter sent to DB');
  const json = (await res.json()) as { ok: boolean; data: { storeCurrency?: string }[] };
  assert.equal(json.data[0]?.storeCurrency, 'GBP');
});
