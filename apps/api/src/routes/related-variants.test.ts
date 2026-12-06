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

const SRC_ID = '11111111-1111-4111-8111-111111111001';
const STORE_ID = '11111111-1111-4111-8111-111111111101';
const REL_VARIANT_PROD_ID = '11111111-1111-4111-8111-111111111002';

test('GET /products/:idOrSlug/related maps product_variants onto variants[] cleanly', async (t) => {
  const selectUrls: string[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/products')) {
        selectUrls.push(decodeURIComponent(url));
        if (url.includes('id=eq.' + SRC_ID) || url.includes('slug=eq.source-item')) {
          return jsonResponse([
            {
              id: SRC_ID,
              slug: 'source-item',
              store_id: STORE_ID,
              category_id: 'fashion',
              subcategory_id: 'outerwear',
              tags: ['wool'],
              rating_avg: 4.8,
              sales_count: 10,
            },
          ]);
        }
        return jsonResponse([
          {
            id: REL_VARIANT_PROD_ID,
            store_id: STORE_ID,
            slug: 'crimson-runner',
            title: 'Crimson Runner Sneaker',
            subtitle: 'Handcrafted suede',
            description: 'Suede runner',
            brand: 'Atelier Kuro',
            fulfillment_type: 'physical',
            category_id: 'fashion',
            subcategory_id: 'footwear',
            price_cents: 16500,
            compare_at_price_cents: null,
            stock_qty: 20,
            track_inventory: true,
            images: [],
            specs: {},
            tags: ['suede'],
            status: 'active',
            is_featured: true,
            rating_avg: 4.9,
            rating_count: 5,
            sales_count: 15,
            stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', currency: 'USD' },
            product_variants: [
              {
                id: '33333333-3333-4333-8333-333333333001',
                product_id: REL_VARIANT_PROD_ID,
                title: 'Crimson / US 9',
                sku: 'KURO-9',
                price_cents: 16500,
                stock_qty: 10,
                options: { Color: 'Crimson', Size: 'US 9' },
                image_url: null,
                is_default: true,
              },
              {
                id: '33333333-3333-4333-8333-333333333002',
                product_id: REL_VARIANT_PROD_ID,
                title: 'Crimson / US 10',
                sku: 'KURO-10',
                price_cents: 16500,
                stock_qty: 10,
                options: { Color: 'Crimson', Size: 'US 10' },
                image_url: null,
                is_default: false,
              },
            ],
          },
        ]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request('/api/v1/products/source-item/related?limit=4', { method: 'GET' }, TEST_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { products: Array<{ id: string; variants?: unknown[] }> } };
  assert.equal(body.ok, true);
  assert.equal(body.data.products.length, 1);
  assert.equal(body.data.products[0]?.id, REL_VARIANT_PROD_ID);
  assert.equal(body.data.products[0]?.variants?.length, 2);
  assert.ok(selectUrls.some((u) => u.includes('product_variants(*)')));
});
