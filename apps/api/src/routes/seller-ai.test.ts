import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
  GEMINI_API_KEY: 'test-gemini-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const SELLER_ID = '99999999-2222-4111-8111-111111111111';
const STORE_ID = '33333333-3333-4111-8111-111111111111';

test('POST /seller/stores/:storeId/ai handles AST/discount errors honestly and sets track_inventory=false for digital products', async (t) => {
  const insertedProducts: Array<Record<string, unknown>> = [];

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const req = input as { url?: string; method?: string };
    const url = new URL(String(req?.url ?? input));
    const method = String((init as { method?: string })?.method ?? req?.method ?? 'GET').toUpperCase();
    const p = url.pathname;

    if (url.hostname === 'generativelanguage.googleapis.com') {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    reply: 'Created your digital guide and tried updating theme & promo.',
                    astOpsJson: JSON.stringify([{ op: 'update_theme', patch: { palette: { primary: '#111111' } } }]),
                    createDiscount: { code: 'SAVE10', type: 'percentage', value: 10 },
                    createProduct: {
                      title: 'Design System PDF',
                      fulfillmentType: 'digital',
                      priceCents: 3900,
                      stockQty: 25,
                    },
                  }),
                },
              ],
            },
          },
        ],
      });
    }

    if (p.includes('/auth/v1/user')) {
      return jsonResponse({ id: SELLER_ID, email: 'seller@example.com', user_metadata: {} });
    }
    if (p.includes('/rest/v1/profiles')) {
      return jsonResponse({
        id: SELLER_ID,
        email: 'seller@example.com',
        role: 'seller',
        full_name: 'Seller',
        avatar_url: null,
      });
    }
    if (p.includes('/rest/v1/stores')) {
      return jsonResponse({
        id: STORE_ID,
        owner_id: SELLER_ID,
        name: 'PixelCraft',
        slug: 'pixelcraft',
        tagline: 'Tools',
        category_id: 'digital-products-b2b',
        subcategory_id: 'ui-kits',
        currency: 'EUR',
        status: 'active',
      });
    }
    if (p.includes('/rest/v1/store_websites')) {
      if (method === 'POST') {
        return jsonResponse({ message: 'simulated db failure' }, 500);
      }
      return jsonResponse(null);
    }
    if (p.includes('/rest/v1/discounts')) {
      if (method === 'POST') {
        return jsonResponse({ message: 'duplicate key value violates unique constraint' }, 409);
      }
      return jsonResponse([]);
    }
    if (p.includes('/rest/v1/products')) {
      if (method === 'POST') {
        const body = JSON.parse(String((init as { body?: string })?.body ?? '{}'));
        insertedProducts.push(body);
        return jsonResponse({
          id: 'prod-new-1',
          store_id: STORE_ID,
          title: body.title,
          slug: body.slug,
          fulfillment_type: body.fulfillment_type,
          track_inventory: body.track_inventory,
          stock_qty: body.stock_qty,
          price_cents: body.price_cents,
          category_id: body.category_id,
          subcategory_id: body.subcategory_id,
          status: 'active',
        }, 201);
      }
      return jsonResponse([]);
    }
    if (p.includes('/rest/v1/orders')) {
      return jsonResponse([]);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/ai`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer seller-token',
      },
      body: JSON.stringify({ message: 'Update theme, add SAVE10, and launch Design System PDF', applyMutations: true }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      reply: string;
      appliedChanges: Array<{ kind: string; summary: string }>;
    };
  };
  assert.equal(body.ok, true);
  assert.deepEqual(
    body.data.appliedChanges.map((c) => c.kind),
    ['product_created']
  );
  assert.ok(body.data.reply.includes('Storefront visual edits could not be saved'));
  assert.ok(body.data.reply.includes('SAVE10'));
  assert.equal(insertedProducts.length, 1);
  assert.equal(insertedProducts[0]?.fulfillment_type, 'digital');
  assert.equal(insertedProducts[0]?.track_inventory, false);
  assert.equal(insertedProducts[0]?.stock_qty, 0);
});

test('POST /seller/stores/:storeId/ai dry-run (applyMutations:false) returns plannedMutations and writes NOTHING', async (t) => {
  const insertedProducts: Array<Record<string, unknown>> = [];
  let discountWrites = 0;
  let websiteWrites = 0;

  t.mock.method(globalThis, 'fetch', (async (input: unknown, init?: unknown): Promise<Response> => {
    const req = input as { url?: string; method?: string };
    const url = new URL(String(req?.url ?? input));
    const method = String((init as { method?: string })?.method ?? req?.method ?? 'GET').toUpperCase();
    const p = url.pathname;

    if (url.hostname === 'generativelanguage.googleapis.com') {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    reply: 'Here is my plan.',
                    astOpsJson: JSON.stringify([
                      { op: 'update_theme', patch: { palette: { primary: '#111111' } } },
                      { op: 'add_section', pageSlug: 'home', section: { type: 'announcement_bar', visible: true, props: {} } },
                    ]),
                    createDiscount: { code: 'SAVE10', type: 'percentage', value: 10 },
                    createProduct: {
                      title: 'Design System PDF',
                      fulfillmentType: 'digital',
                      priceCents: 3900,
                      stockQty: 25,
                    },
                  }),
                },
              ],
            },
          },
        ],
      });
    }

    if (p.includes('/auth/v1/user')) {
      return jsonResponse({ id: SELLER_ID, email: 'seller@example.com', user_metadata: {} });
    }
    if (p.includes('/rest/v1/profiles')) {
      return jsonResponse({
        id: SELLER_ID,
        email: 'seller@example.com',
        role: 'seller',
        full_name: 'Seller',
        avatar_url: null,
      });
    }
    if (p.includes('/rest/v1/stores')) {
      return jsonResponse({
        id: STORE_ID,
        owner_id: SELLER_ID,
        name: 'PixelCraft',
        slug: 'pixelcraft',
        tagline: 'Tools',
        category_id: 'digital-products-b2b',
        subcategory_id: 'ui-kits',
        currency: 'EUR',
        status: 'active',
      });
    }
    if (p.includes('/rest/v1/store_websites')) {
      if (method === 'POST') websiteWrites += 1;
      return jsonResponse(null);
    }
    if (p.includes('/rest/v1/discounts')) {
      if (method === 'POST') discountWrites += 1;
      return jsonResponse([]);
    }
    if (p.includes('/rest/v1/products')) {
      if (method === 'POST') {
        const body = JSON.parse(String((init as { body?: string })?.body ?? '{}'));
        insertedProducts.push(body);
        return jsonResponse({ id: 'prod-new-1', store_id: STORE_ID, title: body.title, slug: body.slug }, 201);
      }
      return jsonResponse([]);
    }
    return jsonResponse([]);
  }) as FetchLike);

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/ai`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer seller-token',
      },
      body: JSON.stringify({ message: 'Update theme, add SAVE10, and launch Design System PDF', applyMutations: false }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      reply: string;
      appliedChanges: Array<{ kind: string }>;
      plannedMutations?: Array<{ kind: string; summary: string }>;
    };
  };
  assert.equal(body.ok, true);

  // Nothing was applied…
  assert.deepEqual(body.data.appliedChanges, []);
  assert.equal(insertedProducts.length, 0);
  assert.equal(discountWrites, 0);
  assert.equal(websiteWrites, 0);

  // …but every proposed mutation is described for the confirmation UX.
  const kinds = (body.data.plannedMutations ?? []).map((m) => m.kind);
  assert.deepEqual(kinds, ['ast_update', 'discount_create', 'product_create']);
  const astPlan = body.data.plannedMutations?.find((m) => m.kind === 'ast_update');
  assert.ok(astPlan?.summary.includes('2 storefront visual edit(s)'));
  assert.ok(astPlan?.summary.includes('update theme'));
  assert.ok(astPlan?.summary.includes('add announcement_bar section'));
  const discountPlan = body.data.plannedMutations?.find((m) => m.kind === 'discount_create');
  assert.ok(discountPlan?.summary.includes('SAVE10'));
  const productPlan = body.data.plannedMutations?.find((m) => m.kind === 'product_create');
  assert.ok(productPlan?.summary.includes('Design System PDF'));
});
