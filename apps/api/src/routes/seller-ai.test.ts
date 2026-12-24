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

const UPDATED_PRODUCT_ROW = {
  id: 'prod-1',
  store_id: STORE_ID,
  title: 'Studio Hoodie',
  slug: 'studio-hoodie',
  subtitle: 'Heavyweight',
  description: 'Winter drop',
  fulfillment_type: 'physical',
  track_inventory: true,
  price_cents: 2500,
  stock_qty: 9,
  sales_count: 3,
  status: 'active',
  category_id: 'apparel',
  subcategory_id: 'hoodies',
  created_at: '2026-12-01T00:00:00Z',
};

function mockSellerAiBackendWithCatalog(options: {
  plannerText: string;
  catalog: Array<Record<string, unknown>>;
  onProductPatch?: (url: URL, body: Record<string, unknown>) => void;
}) {
  return (async (input: unknown, init?: unknown): Promise<Response> => {
    const req = input as { url?: string; method?: string };
    const url = new URL(String(req?.url ?? input));
    const method = String((init as { method?: string })?.method ?? req?.method ?? 'GET').toUpperCase();
    const p = url.pathname;

    if (url.hostname === 'generativelanguage.googleapis.com') {
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: options.plannerText }] } }],
      });
    }
    if (p.includes('/auth/v1/user')) {
      return jsonResponse({ id: SELLER_ID, email: 'seller@example.com', user_metadata: {} });
    }
    if (p.includes('/rest/v1/profiles')) {
      return jsonResponse({ id: SELLER_ID, email: 'seller@example.com', role: 'seller', full_name: 'Seller', avatar_url: null });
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
      return jsonResponse(null);
    }
    if (p.includes('/rest/v1/products')) {
      if (method === 'PATCH') {
        options.onProductPatch?.(url, JSON.parse(String((init as { body?: string })?.body ?? '{}')));
        return jsonResponse({ ...UPDATED_PRODUCT_ROW, ...JSON.parse(String((init as { body?: string })?.body ?? '{}')) });
      }
      return jsonResponse(options.catalog);
    }
    return jsonResponse([]);
  }) as FetchLike;
}

test('POST /seller/stores/:storeId/ai applies product_update store-scoped with only the changed fields', async (t) => {
  const patches: Array<{ url: URL; body: Record<string, unknown> }> = [];
  t.mock.method(
    globalThis,
    'fetch',
    mockSellerAiBackendWithCatalog({
      plannerText: JSON.stringify({
        reply: 'Bumped the hoodie price and stock.',
        updateProduct: { productId: 'prod-1', priceCents: 2500, stockQty: 9 },
      }),
      catalog: [UPDATED_PRODUCT_ROW],
      onProductPatch: (url, body) => patches.push({ url, body }),
    })
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/ai`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller-token' },
      body: JSON.stringify({ message: 'Raise the Studio Hoodie to 25.00 and set stock to 9', applyMutations: true }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { reply: string; appliedChanges: Array<{ kind: string; summary: string }> };
  };
  assert.equal(body.ok, true);
  assert.deepEqual(body.data.appliedChanges.map((c) => c.kind), ['product_updated']);
  assert.ok(body.data.appliedChanges[0]?.summary.includes('Studio Hoodie'));
  assert.ok(body.data.appliedChanges[0]?.summary.includes('price 2500'));
  assert.ok(body.data.appliedChanges[0]?.summary.includes('stock 9'));

  // Exactly one write, double-scoped to the product id AND the caller's store.
  assert.equal(patches.length, 1);
  assert.equal(patches[0]?.url.searchParams.get('id'), 'eq.prod-1');
  assert.equal(patches[0]?.url.searchParams.get('store_id'), `eq.${STORE_ID}`);
  assert.deepEqual(patches[0]?.body, { price_cents: 2500, stock_qty: 9 });
});

test('POST /seller/stores/:storeId/ai dry-run plans product_update and never writes; unknown product reports honestly', async (t) => {
  let patchCount = 0;
  t.mock.method(
    globalThis,
    'fetch',
    mockSellerAiBackendWithCatalog({
      plannerText: JSON.stringify({
        reply: 'Planned the hoodie price bump.',
        updateProduct: { productId: 'prod-1', priceCents: 2500 },
      }),
      catalog: [UPDATED_PRODUCT_ROW],
      onProductPatch: () => {
        patchCount += 1;
      },
    })
  );

  const dry = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/ai`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller-token' },
      body: JSON.stringify({ message: 'Raise the Studio Hoodie price', applyMutations: false }),
    },
    TEST_ENV
  );
  assert.equal(dry.status, 200);
  const dryBody = (await dry.json()) as {
    ok: boolean;
    data: { appliedChanges: Array<{ kind: string }>; plannedMutations?: Array<{ kind: string; summary: string }> };
  };
  assert.equal(dryBody.ok, true);
  assert.deepEqual(dryBody.data.appliedChanges, []);
  assert.deepEqual((dryBody.data.plannedMutations ?? []).map((m) => m.kind), ['product_update']);
  const plan = dryBody.data.plannedMutations?.find((m) => m.kind === 'product_update');
  assert.ok(plan?.summary.includes('Studio Hoodie'));
  assert.ok(plan?.summary.includes('price 2500'));

  // Nothing written during the dry run.
  assert.equal(patchCount, 0);

  // Apply path with an unknown product id: honest notice, still zero writes.
  t.mock.method(
    globalThis,
    'fetch',
    mockSellerAiBackendWithCatalog({
      plannerText: JSON.stringify({
        reply: 'Attempted the price bump.',
        updateProduct: { productId: 'prod-does-not-exist', priceCents: 2500 },
      }),
      catalog: [UPDATED_PRODUCT_ROW],
      onProductPatch: () => {
        patchCount += 1;
      },
    })
  );
  const missing = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/ai`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller-token' },
      body: JSON.stringify({ message: 'Raise the mystery product price', applyMutations: true }),
    },
    TEST_ENV
  );
  assert.equal(missing.status, 200);
  const missingBody = (await missing.json()) as { ok: boolean; data: { reply: string; appliedChanges: Array<{ kind: string }> } };
  assert.equal(missingBody.ok, true);
  assert.deepEqual(missingBody.data.appliedChanges, []);
  assert.ok(missingBody.data.reply.includes('could not be found in this store'));
  assert.equal(patchCount, 0);
});
