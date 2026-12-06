import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPARE_MAX_ITEMS,
  clearCompare,
  readCompareIds,
  writeCompareIds,
} from './compare-storage';

/** Minimal Storage stub (node has no localStorage). */
function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, v); },
  } as Storage;
}

test('readCompareIds returns [], filters junk, and caps at 4', () => {
  assert.deepEqual(readCompareIds(fakeStorage()), []);
  assert.deepEqual(readCompareIds(null), []);

  const s = fakeStorage();
  s.setItem('esai_compare_v1', JSON.stringify(['a', 42, null, 'b', '', 'c', 'd', 'e']));
  assert.deepEqual(readCompareIds(s), ['a', 'b', 'c', 'd']); // junk dropped, cap applied
  assert.equal(COMPARE_MAX_ITEMS, 4);

  s.setItem('esai_compare_v1', 'not json at all');
  assert.deepEqual(readCompareIds(s), []);
});

test('writeCompareIds caps, stores, and clearCompare empties', () => {
  const s = fakeStorage();
  const written = writeCompareIds(['1', '2', '3', '4', '5'], s);
  assert.deepEqual(written, ['1', '2', '3', '4']);
  assert.deepEqual(JSON.parse(s.getItem('esai_compare_v1') as string), ['1', '2', '3', '4']);

  clearCompare(s);
  assert.equal(s.getItem('esai_compare_v1'), null);
  assert.deepEqual(readCompareIds(s), []);
});
