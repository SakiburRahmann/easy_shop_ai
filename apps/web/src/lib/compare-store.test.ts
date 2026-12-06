import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareCountLabel,
  MAX_COMPARE,
  readCompareIds,
  toggleCompareId,
  isEventName,
} from './compare-store';

function withLocalStorage(run: () => void, seed: string | null = null): void {
  const store = new Map<string, string>();
  if (seed !== null) store.set('esai_compare_v1', seed);
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  };
  Object.defineProperty(globalThis, 'window', { value: { localStorage: storage }, configurable: true });
  Object.defineProperty(globalThis.window, 'dispatchEvent', { value: () => true, configurable: true });
  try {
    run();
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
}

test('readCompareIds tolerates missing, corrupt, and non-string entries', () => {
  assert.deepEqual(readCompareIds(), [], 'no window');
  withLocalStorage(
    () => assert.deepEqual(readCompareIds(), ['a', 'b', 'c'], 'non-string entries dropped'),
    JSON.stringify(['a', 'b', 42, null, 'c'])
  );
  withLocalStorage(() => assert.deepEqual(readCompareIds(), []), '{oops');
  withLocalStorage(() => assert.deepEqual(readCompareIds(), []), JSON.stringify({ not: 'array' }));
  // Over-long lists are clamped to MAX_COMPARE.
  withLocalStorage(
    () => assert.equal(readCompareIds().length, MAX_COMPARE),
    JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f'])
  );
});

test('toggleCompareId adds newest-last, evicts oldest beyond MAX_COMPARE, and removes on re-toggle', () => {
  withLocalStorage(() => {
    assert.deepEqual(toggleCompareId('p1'), ['p1']);
    assert.deepEqual(toggleCompareId('p2'), ['p1', 'p2']);
    assert.deepEqual(toggleCompareId('p1'), ['p2'], 're-toggle removes');
    assert.deepEqual(toggleCompareId('p3'), ['p2', 'p3']);
    assert.deepEqual(toggleCompareId('p4'), ['p2', 'p3', 'p4']);
    assert.deepEqual(toggleCompareId('p5'), ['p2', 'p3', 'p4', 'p5'], '4th pick fits, no evict yet');
    toggleCompareId('p6');
    toggleCompareId('p7');
    assert.deepEqual(readCompareIds(), ['p4', 'p5', 'p6', 'p7']);
  }, null);
});

test('compareCountLabel is screen-reader friendly', () => {
  assert.equal(compareCountLabel(0), 'No products selected to compare');
  assert.equal(compareCountLabel(1), '1 product selected to compare');
  assert.equal(compareCountLabel(3), '3 products selected to compare');
});

test('isEventName accepts both event objects and plain strings', () => {
  assert.equal(isEventName('esai:compare-changed'), true);
  assert.equal(isEventName({ type: 'esai:compare-changed' } as Event), true);
  assert.equal(isEventName('esai_compare-changed'), false);
  assert.equal(isEventName({ type: 'storage' } as Event), false);
});
