/**
 * node:test suite for the paginated-list client contract.
 * Run: npx tsx --test src/lib/list-pagination.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { appendPageById, computeHasMore, ORDERS_PAGE_SIZE, STORES_PAGE_SIZE } from './list-pagination';
import type { PaginatedMeta } from '@easyshop/shared';

const meta = (page: number, totalPages: number, total = totalPages * 30, limit = 30): PaginatedMeta =>
  ({ page, limit, total, totalPages }) as PaginatedMeta;

test('computeHasMore: true only strictly below totalPages with items received', () => {
  assert.equal(computeHasMore(meta(1, 3), 30), true);
  assert.equal(computeHasMore(meta(2, 3), 30), true);
  assert.equal(computeHasMore(meta(3, 3), 30), false, 'last page must terminate');
});

test('computeHasMore: single page never reports more', () => {
  assert.equal(computeHasMore(meta(1, 1), 30), false);
  assert.equal(computeHasMore(meta(1, 1), 1), false);
});

test('computeHasMore: empty page terminates even when meta claims more', () => {
  assert.equal(computeHasMore(meta(1, 5), 0), false, 'empty page must stop the loop');
});

test('computeHasMore: missing or malformed meta terminates', () => {
  assert.equal(computeHasMore(undefined, 30), false);
  assert.equal(computeHasMore(null, 30), false);
  assert.equal(computeHasMore({} as PaginatedMeta, 30), false);
  assert.equal(
    computeHasMore({ page: Number.NaN, limit: 30, total: 90, totalPages: Number.NaN } as unknown as PaginatedMeta, 30),
    false,
    'NaN meta must terminate',
  );
  assert.equal(
    computeHasMore(meta(1, 0), 30),
    false,
    'totalPages 0 is malformed and must terminate',
  );
});

test('computeHasMore: non-finite received count terminates', () => {
  assert.equal(computeHasMore(meta(1, 3), Number.NaN), false);
});

test('appendPageById: fresh page appends in order', () => {
  const page1 = [{ id: 'a' }, { id: 'b' }];
  const page2 = [{ id: 'c' }, { id: 'd' }];
  const { items, added } = appendPageById(page1, page2);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.equal(added, 2);
});

test('appendPageById: replayed rows from offset drift are dropped', () => {
  const existing = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  // A new store inserted at the top shifts every offset page: page 2 now
  // re-delivers 'c' plus the genuinely new 'd'.
  const incoming = [{ id: 'c' }, { id: 'd' }];
  const { items, added } = appendPageById(existing, incoming);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.equal(added, 1);
});

test('appendPageById: an all-replay page adds nothing (caller stops)', () => {
  const existing = [{ id: 'a' }, { id: 'b' }];
  const replay = [{ id: 'a' }, { id: 'b' }];
  const { items, added } = appendPageById(existing, replay);
  assert.equal(added, 0);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b'], 'list must stay unchanged');
});

test('appendPageById: empty incoming page is a clean no-append', () => {
  const existing = [{ id: 'a' }];
  const { items, added } = appendPageById(existing, []);
  assert.equal(added, 0);
  assert.deepEqual(items.map((i) => i.id), ['a']);
});

test('appendPageById: duplicates WITHIN one page are collapsed too', () => {
  const { items, added } = appendPageById([], [{ id: 'a' }, { id: 'a' }, { id: 'b' }]);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b']);
  assert.equal(added, 2);
});

test('ORDERS_PAGE_SIZE: matches the /orders API default and stays inside the shared clamp', () => {
  // The API's PaginationQuerySchema clamps limit to 1..100 and defaults to 24;
  // page 1 must render identically to the pre-pagination fixed fetch.
  assert.equal(ORDERS_PAGE_SIZE, 24);
  assert.ok(Number.isInteger(ORDERS_PAGE_SIZE), 'page size must be an integer');
  assert.ok(ORDERS_PAGE_SIZE >= 1 && ORDERS_PAGE_SIZE <= 100, 'page size must satisfy the API clamp');
});

test('ORDERS_PAGE_SIZE is distinct from the directory size (each matches its own API default)', () => {
  // /orders defaults to 24; /stores shipped 30 in the first pagination slice.
  // Keeping both named constants avoids one size silently leaking to the other
  // screen's contract.
  assert.notEqual(ORDERS_PAGE_SIZE, STORES_PAGE_SIZE);
});
