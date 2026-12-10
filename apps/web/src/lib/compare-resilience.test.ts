import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SINGLE_SELECT_UNAVAILABLE_NOTICE,
  missingCompareIds,
  orderCompareProducts,
  pruneCompareIds,
  unavailableCompareNotice,
} from './compare-resilience';

const P = (id: string) => ({ id });

test('missingCompareIds finds requested ids the server did not return', () => {
  // silent-drop shape: 2 requested, server returned only the first
  assert.deepEqual(missingCompareIds(['a', 'b'], [P('a')]), ['b']);
  // all stale
  assert.deepEqual(missingCompareIds(['a', 'b'], []), ['a', 'b']);
  // nothing missing
  assert.deepEqual(missingCompareIds(['a', 'b'], [P('b'), P('a')]), []);
  // duplicates in the requested list never duplicate the missing list
  assert.deepEqual(missingCompareIds(['a', 'a', 'b'], [P('a')]), ['b']);
  // empty selection
  assert.deepEqual(missingCompareIds([], [P('a')]), []);
});

test('pruneCompareIds keeps healthy ids in order and drops dead ones', () => {
  assert.deepEqual(pruneCompareIds(['a', 'b', 'c'], ['b']), ['a', 'c']);
  assert.deepEqual(pruneCompareIds(['a', 'b'], ['a', 'b']), []);
  assert.deepEqual(pruneCompareIds(['a', 'b'], []), ['a', 'b']);
  assert.deepEqual(pruneCompareIds([], ['a']), []);
});

test('orderCompareProducts returns API rows in the user selection order', () => {
  // PostgREST row order is not selection order: user picked a, then b
  const ordered = orderCompareProducts(['a', 'b', 'c'], [P('c'), P('a'), P('b')]);
  assert.deepEqual(ordered.map((p) => p.id), ['a', 'b', 'c']);
  // rows the server dropped never resurrect as undefined
  assert.deepEqual(orderCompareProducts(['a', 'ghost'], [P('a')]).map((p) => p.id), ['a']);
});

test('unavailableCompareNotice copy contract', () => {
  assert.equal(unavailableCompareNotice(0), '');
  assert.equal(
    unavailableCompareNotice(1),
    '1 item in your comparison is no longer available and was removed.',
  );
  assert.equal(
    unavailableCompareNotice(3),
    '3 items in your comparison are no longer available and were removed.',
  );
});

test('single-select unavailable notice copy contract', () => {
  assert.equal(
    SINGLE_SELECT_UNAVAILABLE_NOTICE,
    'The product you selected is no longer available. Browse the catalog to pick another one.',
  );
});
