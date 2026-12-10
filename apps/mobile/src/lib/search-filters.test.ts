import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePriceFilterCents } from './search-filters';

test('sanitizePriceFilterCents keeps positive finite bounds (rounded)', () => {
  assert.equal(sanitizePriceFilterCents(5000), 5000);
  assert.equal(sanitizePriceFilterCents(4999.6), 5000);
  assert.equal(sanitizePriceFilterCents(1), 1);
});

test('sanitizePriceFilterCents rejects zero and negative bounds as "no filter"', () => {
  // The PR #307 planner bug class: a zero bound shipped as a hard filter can
  // never match a paid product, so it must read as "no bound", not "$0 max".
  assert.equal(sanitizePriceFilterCents(0), undefined);
  assert.equal(sanitizePriceFilterCents(-1), undefined);
  assert.equal(sanitizePriceFilterCents(-5000), undefined);
});

test('sanitizePriceFilterCents rejects non-finite and non-number values', () => {
  assert.equal(sanitizePriceFilterCents(NaN), undefined);
  assert.equal(sanitizePriceFilterCents(Infinity), undefined);
  assert.equal(sanitizePriceFilterCents(-Infinity), undefined);
  assert.equal(sanitizePriceFilterCents('5000'), undefined);
  assert.equal(sanitizePriceFilterCents(null), undefined);
  assert.equal(sanitizePriceFilterCents(undefined), undefined);
});
