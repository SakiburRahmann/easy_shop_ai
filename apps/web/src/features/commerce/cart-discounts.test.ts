import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CART_DISCOUNTS_STORAGE_KEY,
  calculateCartNetPayableCents,
  clearStoredPromoCodes,
  normalizePromoCode,
  readStoredPromoCodes,
  sumValidDiscountCents,
  writeStoredPromoCodes,
} from './cart-discounts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('normalizePromoCode trims, uppercases, and strips unsafe chars', () => {
  assert.equal(normalizePromoCode('  save-20! '), 'SAVE-20');
  assert.equal(normalizePromoCode('a'.repeat(40)), 'A'.repeat(32));
});

test('read/write/clearStoredPromoCodes roundtrips clean codes and drops blanks', () => {
  const storage = createMemoryStorage();
  writeStoredPromoCodes({ 'store-1': ' save15 ', 'store-2': '   ' }, storage);
  assert.deepEqual(readStoredPromoCodes(storage), { 'store-1': 'SAVE15' });
  assert.ok(storage.getItem(CART_DISCOUNTS_STORAGE_KEY));

  clearStoredPromoCodes(storage);
  assert.deepEqual(readStoredPromoCodes(storage), {});
});

test('readStoredPromoCodes handles malformed JSON gracefully', () => {
  const storage = createMemoryStorage();
  storage.setItem(CART_DISCOUNTS_STORAGE_KEY, '{not-json');
  assert.deepEqual(readStoredPromoCodes(storage), {});
});

test('sumValidDiscountCents sums only valid store entries and clamps net total at zero', () => {
  const total = sumValidDiscountCents(['s1', 's2', 's3'], {
    s1: { status: 'valid', code: 'A', discountCents: 500 },
    s2: { status: 'invalid', code: 'B', discountCents: 999 },
    s3: { status: 'valid', code: 'C', discountCents: 300 },
  });
  assert.equal(total, 800);
  assert.equal(calculateCartNetPayableCents(2000, total), 1200);
  assert.equal(calculateCartNetPayableCents(500, total), 0);
});
