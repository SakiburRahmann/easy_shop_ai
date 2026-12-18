import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductDTO } from '@easyshop/shared';
import {
  formatAddedCell,
  nextSortDirection,
  parseInlinePriceCents,
  parseInlineStockQty,
  sortProductsForTable,
  type ProductsTableSort,
} from './products-table-helpers';

function makeProduct(overrides: Partial<ProductDTO> = {}): ProductDTO {
  return {
    id: 'prod-1',
    storeId: 'store-1',
    storeSlug: 'store',
    slug: 'prod-1',
    title: 'Alpha Tee',
    subtitle: 'Soft cotton',
    description: 'A tee',
    brand: '',
    fulfillmentType: 'physical',
    categoryId: '',
    subcategoryId: '',
    priceCents: 1900,
    compareAtPriceCents: null,
    stockQty: 10,
    salesCount: 3,
    status: 'active',
    images: [],
    specs: {},
    tags: [],
    isFeatured: false,
    ratingAvg: 0,
    ratingCount: 0,
    trackInventory: true,
    serviceSlots: [],
    wholesaleTiers: [],
    createdAt: '2026-12-01T09:00:00Z',
    ...overrides,
  } as ProductDTO;
}

const FIXTURE: ProductDTO[] = [
  makeProduct({ id: 'a', title: 'banana Case', priceCents: 500, stockQty: 2, salesCount: 9, createdAt: '2026-12-18T10:00:00Z' }),
  makeProduct({ id: 'b', title: 'Alpha Tee', priceCents: 1900, stockQty: 10, salesCount: 3, createdAt: '2026-12-15T09:00:00Z' }),
  makeProduct({ id: 'c', title: 'alpha tee', priceCents: 2500, stockQty: 0, salesCount: 3, createdAt: '2026-12-16T09:00:00.500Z' }),
  makeProduct({ id: 'd', title: 'Chai Set', priceCents: 1900, stockQty: 7, salesCount: 1, createdAt: 'not-a-date' }),
];

test('sortProductsForTable with null sort preserves the API order without mutating input', () => {
  const input = [...FIXTURE];
  const out = sortProductsForTable(input, null);
  assert.deepEqual(out.map((p) => p.id), ['a', 'b', 'c', 'd']);
  assert.equal(out, input, 'null sort returns the same array (no copy, no work)');
  assert.deepEqual(input.map((p) => p.id), ['a', 'b', 'c', 'd'], 'input untouched');
});

test('sortProductsForTable sorts title case-insensitively with deterministic tie-breaks', () => {
  const asc = sortProductsForTable(FIXTURE, { column: 'title', direction: 'asc' });
  assert.deepEqual(asc.map((p) => p.id), ['b', 'c', 'a', 'd']);
  const desc = sortProductsForTable(FIXTURE, { column: 'title', direction: 'desc' });
  // desc orders the primary key descending but ties (b/c same title) keep
  // the direction-independent id tie-break: chai > banana > alpha(b,c)
  assert.deepEqual(desc.map((p) => p.id), ['d', 'a', 'b', 'c']);
});

test('sortProductsForTable sorts numeric columns and ties fall back to title then id', () => {
  // priceCents: a(500) < b=d(1900 tie -> title 'alpha tee' < 'chai set') < c(2500)
  const price = sortProductsForTable(FIXTURE, { column: 'price', direction: 'asc' });
  assert.deepEqual(price.map((p) => p.id), ['a', 'b', 'd', 'c']);
  const priceDesc = sortProductsForTable(FIXTURE, { column: 'price', direction: 'desc' });
  // desc keeps the SAME tie-break direction (title asc, not mirrored):
  // c(2500) first, then the b/d tie at 1900 resolves 'alpha tee' < 'chai set'
  assert.deepEqual(priceDesc.map((p) => p.id), ['c', 'b', 'd', 'a']);
  // sales: a(9) first; c=b (3) tie -> title equal -> id asc (b before c); d(1)
  const sales = sortProductsForTable(FIXTURE, { column: 'sales', direction: 'desc' });
  assert.deepEqual(sales.map((p) => p.id), ['a', 'b', 'c', 'd']);
  // stock: c(0), a(2), d(7), b(10)
  const stock = sortProductsForTable(FIXTURE, { column: 'stock', direction: 'asc' });
  assert.deepEqual(stock.map((p) => p.id), ['c', 'a', 'd', 'b']);
});

test('sortProductsForTable compares created as instants, unparseable timestamps sort oldest', () => {
  const desc = sortProductsForTable(FIXTURE, { column: 'created', direction: 'desc' });
  // a (12-18) > c (12-16 .5) > b (12-15) > d (unparseable, oldest)
  assert.deepEqual(desc.map((p) => p.id), ['a', 'c', 'b', 'd']);
  const asc = sortProductsForTable(FIXTURE, { column: 'created', direction: 'asc' });
  assert.deepEqual(asc.map((p) => p.id), ['d', 'b', 'c', 'a']);
});

test('sortProductsForTable is stable for fully equal rows and works on empty/single inputs', () => {
  const dupes = [
    makeProduct({ id: 'x', title: 'Same', priceCents: 100 }),
    makeProduct({ id: 'y', title: 'Same', priceCents: 100 }),
  ];
  const sorted = sortProductsForTable(dupes, { column: 'price', direction: 'desc' });
  assert.deepEqual(sorted.map((p) => p.id), ['x', 'y'], 'id tie-break keeps deterministic order');
  assert.deepEqual(sortProductsForTable([], { column: 'price', direction: 'asc' }), []);
  const single = [makeProduct({ id: 'only' })];
  assert.deepEqual(sortProductsForTable(single, { column: 'title', direction: 'desc' }), single);
});

test('nextSortDirection defaults per column and flips the active column', () => {
  assert.deepEqual(nextSortDirection(null, 'title'), { column: 'title', direction: 'asc' });
  assert.deepEqual(nextSortDirection(null, 'created'), { column: 'created', direction: 'desc' });
  assert.deepEqual(nextSortDirection({ column: 'title', direction: 'asc' }, 'title'), {
    column: 'title',
    direction: 'desc',
  });
  assert.deepEqual(nextSortDirection({ column: 'created', direction: 'desc' }, 'created'), {
    column: 'created',
    direction: 'asc',
  });
  assert.deepEqual(
    nextSortDirection({ column: 'title', direction: 'desc' }, 'price'),
    { column: 'price', direction: 'asc' },
    'switching columns resets to that column default',
  );
});

test('parseInlinePriceCents accepts plain amounts and converts to cents', () => {
  assert.equal(parseInlinePriceCents('12'), 1200);
  assert.equal(parseInlinePriceCents('12.5'), 1250);
  assert.equal(parseInlinePriceCents('12.50'), 1250);
  assert.equal(parseInlinePriceCents('0'), 0);
  assert.equal(parseInlinePriceCents('0.05'), 5);
  assert.equal(parseInlinePriceCents('  7  '), 700, 'surrounding whitespace is trimmed');
  assert.equal(parseInlinePriceCents('21474836.47'), 2147483647, 'int4 ceiling exactly');
});

test('parseInlinePriceCents rejects malformed or unsafe amounts', () => {
  assert.equal(parseInlinePriceCents(''), null);
  assert.equal(parseInlinePriceCents('   '), null);
  assert.equal(parseInlinePriceCents('abc'), null);
  assert.equal(parseInlinePriceCents('-1'), null);
  assert.equal(parseInlinePriceCents('12.'), null);
  assert.equal(parseInlinePriceCents('12.345'), null, 'three decimals is not a cent amount');
  assert.equal(parseInlinePriceCents('1,000'), null, 'comma grouping is rejected, not guessed');
  assert.equal(parseInlinePriceCents('$12'), null, 'currency symbols are rejected');
  assert.equal(parseInlinePriceCents('2147483647'), null, 'dollars overflowing int4 cents');
  assert.equal(parseInlinePriceCents('12 50'), null);
});

test('parseInlineStockQty accepts nonnegative integers only', () => {
  assert.equal(parseInlineStockQty('0'), 0);
  assert.equal(parseInlineStockQty('25'), 25);
  assert.equal(parseInlineStockQty('  7 '), 7);
  assert.equal(parseInlineStockQty('007'), 7, 'leading zeros are still a plain integer');
  assert.equal(parseInlineStockQty('2147483647'), 2147483647);
  assert.equal(parseInlineStockQty('-3'), null);
  assert.equal(parseInlineStockQty('2.5'), null, 'stock is a count, not an amount');
  assert.equal(parseInlineStockQty(''), null);
  assert.equal(parseInlineStockQty('abc'), null);
  assert.equal(parseInlineStockQty('2147483648'), null, 'int4 overflow');
});

test('formatAddedCell renders the UTC calendar date and is defensive on short strings', () => {
  assert.equal(formatAddedCell('2026-12-18T17:23:45Z'), '2026-12-18');
  assert.equal(formatAddedCell('2026-12-18T10:00:00.500Z'), '2026-12-18');
  assert.equal(formatAddedCell('short'), 'short');
});

test('sort toggle type surface keeps column/direction exhaustive', () => {
  const sort: ProductsTableSort = { column: 'sales', direction: 'asc' };
  assert.equal(sort.direction, 'asc');
});
