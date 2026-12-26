import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaginatedMeta } from '@easyshop/shared';
import { appendPageById, computeHasMore, SEARCH_PAGE_SIZE } from './list-pagination';

function meta(page: number, totalPages: number): PaginatedMeta {
  return { page, limit: 30, total: totalPages * 30, totalPages };
}

test('computeHasMore is true while page < totalPages', () => {
  assert.equal(computeHasMore(meta(1, 3), 30), true);
  assert.equal(computeHasMore(meta(2, 3), 30), true);
});

test('computeHasMore is false on the last page', () => {
  assert.equal(computeHasMore(meta(3, 3), 30), false);
  assert.equal(computeHasMore(meta(1, 1), 12), false);
});

test('computeHasMore never pages without a usable meta', () => {
  // A broken envelope must stop the list, not drive an unbounded fetch loop.
  assert.equal(computeHasMore(undefined, 30), false);
  assert.equal(computeHasMore(null, 30), false);
});

test('computeHasMore never pages past an empty page', () => {
  // Degenerate meta claiming more pages but the page came back empty.
  assert.equal(computeHasMore(meta(1, 4), 0), false);
});

test('computeHasMore survives malformed numeric fields', () => {
  assert.equal(
    computeHasMore({ page: NaN, limit: 30, total: 0, totalPages: NaN }, 5),
    false
  );
  assert.equal(computeHasMore(meta(2, 3), 5), true);
});

test('appendPageById appends a fresh page in order', () => {
  const a = { id: 'a', name: 'A' };
  const b = { id: 'b', name: 'B' };
  const c = { id: 'c', name: 'C' };
  const res = appendPageById([a, b], [c]);
  assert.deepEqual(res.items, [a, b, c]);
  assert.equal(res.added, 1);
});

test('appendPageById drops rows replayed across a page boundary', () => {
  // Offset pagination can replay a row while the catalog shifts between
  // fetches; duplicates would crash React key reconciliation on the grid.
  const a = { id: 'a', name: 'A' };
  const b = { id: 'b', name: 'B' };
  const res = appendPageById([a], [a, b]);
  assert.deepEqual(res.items, [a, b]);
  assert.equal(res.added, 1);
});

test('appendPageById reports zero added when a page replays entirely', () => {
  const a = { id: 'a', name: 'A' };
  const res = appendPageById([a], [a]);
  assert.deepEqual(res.items, [a]);
  assert.equal(res.added, 0);
});

test('appendPageById keeps existing order and accepts empty pages', () => {
  const a = { id: 'a', name: 'A' };
  const res = appendPageById([a], []);
  assert.deepEqual(res.items, [a]);
  assert.equal(res.added, 0);
  assert.deepEqual(appendPageById([], []).items, []);
});

test('SEARCH_PAGE_SIZE matches the established page size', () => {
  // The screen previously hardcoded 30; the constant keeps the contract in
  // one place (server clamps page size at 50).
  assert.equal(SEARCH_PAGE_SIZE, 30);
});
