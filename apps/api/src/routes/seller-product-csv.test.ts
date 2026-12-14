import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';
import { PRODUCT_CSV_HEADER } from '../lib/product-csv.js';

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
const OTHER_ID = '22222222-4444-4111-8111-222222222222';
const STORE_ID = '99999999-0000-4000-8000-000000000011';

interface CapturedCall {
  url: string;
  method: string;
  body?: string;
}

function storeRow(ownerId: string, status = 'active') {
  return {
    id: STORE_ID,
    owner_id: ownerId,
    slug: 'owned-shop',
    name: 'Owned Shop',
    tagline: 'Tagline',
    description: 'Desc',
    category_id: 'fashion-apparel',
    subcategory_id: 'clothing-store',
    currency: 'USD',
    status,
    is_featured: false,
    rating_avg: 0,
    rating_count: 0,
    follower_count: 0,
    created_at: new Date().toISOString(),
  };
}

function productRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000001',
    store_id: STORE_ID,
    title: 'Linen Shirt, "Summer" Edition',
    slug: 'linen-shirt',
    subtitle: 'Cool cotton',
    description: 'A shirt, with commas, and quotes.',
    brand: 'Atelier',
    fulfillment_type: 'physical',
    category_id: 'fashion-apparel',
    subcategory_id: 'clothing-store',
    price_cents: 4900,
    compare_at_price_cents: 5900,
    cost_cents: null,
    sku: 'LS-001',
    stock_qty: 12,
    track_inventory: true,
    digital_file_url: null,
    service_duration_mins: null,
    service_slots: [],
    wholesale_tiers: [],
    images: ['https://img.example.com/a.png'],
    specs: {},
    tags: ['linen', 'summer sale'],
    status: 'active',
    is_featured: false,
    rating_avg: 0,
    rating_count: 0,
    sales_count: 0,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

/**
 * Auth/profile/store reads for an owner (or intruder) session; records every
 * write to /rest/v1/products and answers product SELECTs from `productRows`.
 */
function mockSellerFetch(
  captured: CapturedCall[],
  opts: { ownerId?: string; storeStatus?: string; productRows?: Record<string, unknown>[]; insertError?: string } = {}
) {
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
      return jsonResponse(storeRow(opts.ownerId ?? OWNER_ID, opts.storeStatus ?? 'active'));
    }
    if (url.includes('/rest/v1/products') && method === 'GET') {
      return jsonResponse(opts.productRows ?? []);
    }
    if (url.includes('/rest/v1/products') && method === 'POST') {
      captured.push({ url, method, body: init?.body });
      if (opts.insertError) {
        return jsonResponse({ message: opts.insertError, code: '23505' }, 409);
      }
      return jsonResponse(opts.productRows ?? []);
    }
    return jsonResponse([], 404);
  }) as FetchLike;
}

function validCsv(): string {
  return [
    PRODUCT_CSV_HEADER.join(','),
    'LS-001,Linen Shirt,linen-shirt,Cool cotton,Desc,Atelier,physical,fashion-apparel,clothing-store,4900,5900,,12,true,active,linen|summer sale,https://img.example.com/a.png',
    'MUG-02,Tea Mug,mug-02,Handglazed,,Kiln,physical,home-living,kitchen-dining,1500,,,3,false,active,,',
  ].join('\n');
}

async function importCsv(csv: string, mode: 'dry-run' | 'commit') {
  return app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/import`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv, mode }),
    },
    TEST_ENV
  );
}

async function exportCsv() {
  return app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/export.csv`,
    { method: 'GET', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
}

test('import requires authentication', async () => {
  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/products/import`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv: 'title,slug,category_id,subcategory_id,price_cents\nA,a,fashion-apparel,clothing-store,100', mode: 'dry-run' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 401);
});

test('import on a store the caller does not own is 403 and performs zero DB writes', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured, { ownerId: OTHER_ID }));
  const res = await importCsv(validCsv(), 'dry-run');
  assert.equal(res.status, 403);
  assert.equal(captured.length, 0, 'cross-tenant import must not touch products');
});

test('dry-run: valid CSV reports every row valid without touching the database', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const res = await importCsv(validCsv(), 'dry-run');
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { ok: boolean; mode: string; validRows: number; invalidRows: number; errors: unknown[] };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.mode, 'dry-run');
  assert.equal(body.data.validRows, 2);
  assert.equal(body.data.invalidRows, 0);
  assert.deepEqual(body.data.errors, []);
  assert.equal(captured.length, 0, 'dry-run must never write');
});

test('dry-run: per-row errors carry row numbers and field names (schema + taxonomy)', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = [
    PRODUCT_CSV_HEADER.join(','),
    // row 2: price "abc" fails the int schema
    'X-1,Bad Price,bad-price,,,,,fashion-apparel,clothing-store,abc,,,0,true,active,,',
    // row 3: invalid category/subcategory pair
    'X-2,Dup Slug,linen-shirt,Cool cotton,,,,fashion-apparel,not-a-store,1500,,,0,true,draft,,',
  ].join('\n');
  const res = await importCsv(csv, 'dry-run');
  const body = (await res.json()) as {
    ok: boolean;
    data: {
      ok: boolean;
      validRows: number;
      invalidRows: number;
      errors: Array<{ row: number; field: string; message: string }>;
    };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.ok, false);
  const rows = new Set(body.data.errors.map((e) => e.row));
  assert.ok(rows.has(2), 'row 2 (first data row) must be reported');
  const fields = body.data.errors.filter((e) => e.row === 2).map((e) => e.field);
  assert.ok(fields.includes('priceCents'), 'missing price must surface as a field error');
  assert.ok(
    body.data.errors.some((e) => e.row === 3 && e.field === 'subcategoryId'),
    'invalid category pair must surface on row 3'
  );
});

test('dry-run: duplicate slugs and skus within the file are reported per row', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = [
    PRODUCT_CSV_HEADER.join(','),
    'S-1,First,first-slug,,,,,fashion-apparel,clothing-store,100,,,1,true,active,,',
    'S-2,Second,first-slug,,,,,fashion-apparel,clothing-store,200,,,2,true,active,,',
    'S-3,Third,third-slug,,,,,fashion-apparel,clothing-store,300,,,3,true,active,,',
  ].join('\n');
  const res = await importCsv(csv, 'dry-run');
  const body = (await res.json()) as {
    data: { ok: boolean; errors: Array<{ row: number; field: string; message: string }> };
  };
  assert.equal(body.data.ok, false);
  const dup = body.data.errors.find((e) => e.field === 'slug');
  assert.ok(dup, 'duplicate slug must be reported');
  assert.equal(dup.row, 3, 'the SECOND occurrence carries the error');
  assert.ok(dup.message.includes('row 2'));
});

test('commit with any validation error returns the report and inserts NOTHING', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = [
    PRODUCT_CSV_HEADER.join(','),
    'OK-1,Good Product,good-slug,,,,,fashion-apparel,clothing-store,100,,,1,true,active,,',
    'BAD-2,Bad Row,bad slug with spaces,,,,,fashion-apparel,clothing-store,100,,,1,true,active,,',
  ].join('\n');
  const res = await importCsv(csv, 'commit');
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: { ok: boolean; errors: unknown[] } };
  assert.equal(body.data.ok, false);
  assert.equal(captured.length, 0, 'all-or-nothing: a single bad row must prevent the insert');
});

test('commit all-valid rows issues ONE bulk insert and reports the inserted count', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured, { productRows: [productRow()] }));
  const res = await importCsv(validCsv(), 'commit');
  assert.equal(res.status, 201);
  const body = (await res.json()) as { data: { ok: boolean; inserted: number; mode: string } };
  assert.equal(body.data.ok, true);
  assert.equal(body.data.mode, 'commit');
  assert.equal(body.data.inserted, 2);

  const inserts = captured.filter((call) => call.method === 'POST');
  assert.equal(inserts.length, 1, 'exactly one bulk insert (one transaction)');
  const rows = JSON.parse(inserts[0]?.body ?? '[]') as Array<Record<string, unknown>>;
  const row0 = rows[0] ?? {};
  const row1 = rows[1] ?? {};
  assert.equal(rows.length, 2);
  assert.equal(row0.store_id, STORE_ID);
  assert.equal(row0.slug, 'linen-shirt');
  assert.equal(row0.price_cents, 4900);
  assert.equal(row1.slug, 'mug-02');
  assert.equal(row1.track_inventory, false, 'explicit false must survive the round-trip');
  assert.deepEqual(row0.tags, ['linen', 'summer sale'], 'pipe-separated tags become arrays');
  assert.deepEqual(row0.images, ['https://img.example.com/a.png']);
});

test('commit: a DB-level conflict returns IMPORT_CONFLICT and the rollback is honest', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    mockSellerFetch(captured, { insertError: 'duplicate key value violates unique constraint "products_slug_key"' })
  );
  const res = await importCsv(validCsv(), 'commit');
  assert.equal(res.status, 409);
  const body = (await res.json()) as { error: { code: string; message: string } };
  assert.equal(body.error.code, 'IMPORT_CONFLICT');
  assert.ok(body.error.message.includes('rolled back'));
});

test('header guard: unknown columns are rejected, not silently dropped', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = 'title,slug,category_id,subcategory_id,price_cents,sneaky_column\nA,a,fashion-apparel,clothing-store,100,x';
  const res = await importCsv(csv, 'dry-run');
  const body = (await res.json()) as { data: { ok: boolean; errors: Array<{ field: string; message: string }> } };
  assert.equal(body.data.ok, false);
  const headerErr = body.data.errors.find((e) => e.field === 'header');
  assert.ok(headerErr);
  assert.ok(headerErr.message.includes('sneaky_column'));
});

test('header guard: missing required columns are fatal', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = 'title,slug\nA,a';
  const res = await importCsv(csv, 'dry-run');
  const body = (await res.json()) as { data: { errors: Array<{ field: string; message: string }> } };
  const headerErr = body.data.errors.find((e) => e.field === 'header');
  assert.ok(headerErr);
  assert.ok(headerErr.message.includes('category_id'));
});

test('ragged row (unquoted comma) is a row-level error with a fix hint', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured));
  const csv = [
    PRODUCT_CSV_HEADER.join(','),
    'X-1,Tea, green,tea-slug,,', // 5 cells vs 17 header cells
  ].join('\n');
  const res = await importCsv(csv, 'dry-run');
  const body = (await res.json()) as { data: { errors: Array<{ field: string; message: string }> } };
  const ragged = body.data.errors.find((e) => e.field === 'csv');
  assert.ok(ragged);
  assert.ok(ragged.message.includes('Quote fields'));
});

test('export.csv: auth + non-owner are enforced on the export path too', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(captured, { ownerId: OTHER_ID }));
  const res = await exportCsv();
  assert.equal(res.status, 403);
  assert.equal(captured.length, 0);
});

test('export.csv: emits the canonical header and round-trips comma/quote fields', async (t) => {
  const captured: CapturedCall[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    mockSellerFetch(captured, { productRows: [productRow()] })
  );
  const res = await exportCsv();
  assert.equal(res.status, 200);
  assert.ok((res.headers.get('content-type') ?? '').includes('text/csv'));
  const text = await res.text();
  const lines = text.trimEnd().split('\n');
  const headerLine = lines[0] ?? '';
  const productLine = lines[1] ?? '';
  assert.equal(headerLine, PRODUCT_CSV_HEADER.join(','));
  assert.equal(lines.length, 2, 'header + one product');
  assert.ok(productLine.includes('"Linen Shirt, ""Summer"" Edition"'), 'comma+quote title is escaped');
  assert.ok(productLine.endsWith('linen|summer sale,https://img.example.com/a.png'), 'tags/images pipe-joined within fields, comma between fields');
});

test('export -> import round-trip: formula-lookalike values are guarded for Excel and restored on import', async (t) => {
  const dangerous = productRow({
    title: "=cmd|'/c calc'!A0",
    subtitle: '+bonus bundle',
    brand: '-West & Co',
    sku: '-SKU-1',
    tags: ['=sum', 'sale'],
  });

  // Export: every OWASP dangerous lead char must be written with the
  // spreadsheet text-marker prefix, so opening the file in Excel/LibreOffice
  // shows text instead of executing formulas (CWE-1236).
  const exportCapture: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(exportCapture, { productRows: [dangerous] }));
  const exported = await exportCsv();
  assert.equal(exported.status, 200);
  const text = await exported.text();
  const productLine = text.trimEnd().split('\n')[1] ?? '';
  assert.ok(productLine.includes("'=cmd|'/c calc'!A0"), 'title carries the formula guard');
  assert.ok(productLine.includes("'+bonus bundle"), 'subtitle carries the formula guard');
  assert.ok(productLine.includes('\'-West & Co'), 'brand carries the formula guard');

  // Import the exported file back: the guard must be stripped so the stored
  // values are EXACTLY what the export read from the DB (round-trip honesty).
  const importCapture: CapturedCall[] = [];
  t.mock.method(globalThis, 'fetch', mockSellerFetch(importCapture, { productRows: [dangerous] }));
  const res = await importCsv(text, 'commit');
  assert.equal(res.status, 201);
  const inserts = importCapture.filter((call) => call.method === 'POST');
  assert.equal(inserts.length, 1);
  const rows = JSON.parse(inserts[0]?.body ?? '[]') as Array<Record<string, unknown>>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.title, "=cmd|'/c calc'!A0");
  assert.equal(rows[0]?.subtitle, '+bonus bundle');
  assert.equal(rows[0]?.brand, '-West & Co');
  assert.equal(rows[0]?.sku, '-SKU-1');
  assert.deepEqual(rows[0]?.tags, ['=sum', 'sale']);
});
