import test from 'node:test';
import assert from 'node:assert/strict';
import type { CartDTO, CartStoreBreakdownDTO } from '@easyshop/shared';
import { cartCurrencies, groupCartTotalsByCurrency, hasMixedCurrencies } from './cart-currency-groups';

function makeGroup(
  storeId: string,
  currency: string,
  amounts: Partial<Pick<CartStoreBreakdownDTO, 'subtotalCents' | 'discountCents' | 'shippingCents' | 'taxCents' | 'totalCents'>> = {},
): CartStoreBreakdownDTO {
  return {
    store: { id: storeId, slug: storeId, name: `Store ${storeId}`, logoUrl: null, currency },
    shippingProfile: null,
    items: [],
    subtotalCents: amounts.subtotalCents ?? 0,
    discountCents: amounts.discountCents ?? 0,
    shippingCents: amounts.shippingCents ?? 0,
    taxCents: amounts.taxCents ?? 0,
    totalCents: amounts.totalCents ?? 0,
    discountCode: null,
  };
}

function cartOf(groups: CartStoreBreakdownDTO[]): Pick<CartDTO, 'stores'> {
  return { stores: groups };
}

test('cartCurrencies lists unique normalized codes in first-appearance order', () => {
  const currencies = cartCurrencies(cartOf([
    makeGroup('s1', 'usd'),
    makeGroup('s2', 'USD'),
    makeGroup('s3', 'BDT'),
    makeGroup('s4', 'bdt'),
    makeGroup('s5', 'eur'),
  ]));
  assert.deepEqual(currencies, ['USD', 'BDT', 'EUR']);
});

test('hasMixedCurrencies is false for single-currency carts and true across currencies', () => {
  assert.equal(hasMixedCurrencies(cartOf([makeGroup('s1', 'USD'), makeGroup('s2', 'usd')])), false);
  assert.equal(hasMixedCurrencies(cartOf([makeGroup('s1', 'USD'), makeGroup('s2', 'BDT')])), true);
});

test('groupCartTotalsByCurrency never sums across currencies (MKT-02 regression)', () => {
  // USD store: $50 subtotal; BDT store: ৳2,500 subtotal. The old global
  // summary displayed (5000 + 250000) = 255000 as "$2,550.00" — a number in
  // no real currency.
  const cart = cartOf([
    makeGroup('usd-store', 'USD', { subtotalCents: 5000, shippingCents: 500, taxCents: 250, totalCents: 5750 }),
    makeGroup('bdt-store', 'BDT', { subtotalCents: 250000, shippingCents: 15000, taxCents: 0, totalCents: 265000 }),
  ]);
  const groups = groupCartTotalsByCurrency(cart);
  assert.deepEqual(groups.map((g) => g.currency), ['USD', 'BDT']);
  assert.deepEqual(
    groups.map((g) => [g.subtotalCents, g.shippingCents, g.taxCents, g.totalCents, g.netTotalCents]),
    [
      [5000, 500, 250, 5750, 5750],
      [250000, 15000, 0, 265000, 265000],
    ],
  );
});

test('promo codes attribute to their own store and only discount that currency bucket', () => {
  const cart = cartOf([
    makeGroup('usd-store', 'USD', { totalCents: 5750 }),
    makeGroup('bdt-store', 'BDT', { totalCents: 265000 }),
  ]);
  const groups = groupCartTotalsByCurrency(cart, { 'bdt-store': 15000 });
  const usd = groups.find((g) => g.currency === 'USD')!;
  const bdt = groups.find((g) => g.currency === 'BDT')!;
  assert.equal(usd.promoCents, 0);
  assert.equal(usd.netTotalCents, 5750);
  assert.equal(bdt.promoCents, 15000);
  assert.equal(bdt.netTotalCents, 265000 - 15000);
});

test('invalid or non-positive promo amounts are ignored, and the net total floors at zero', () => {
  const cart = cartOf([makeGroup('s1', 'USD', { totalCents: 1000 })]);
  const groups = groupCartTotalsByCurrency(cart, { s1: 5000 });
  assert.equal(groups[0]!.promoCents, 5000);
  assert.equal(groups[0]!.netTotalCents, 0, 'a promo larger than the total never makes the shopper total negative');
});

test('unknown or missing store currencies fall back to the USD display default, like formatMoney', () => {
  const cart = cartOf([
    makeGroup('s1', ''),
    makeGroup('s2', 'not-a-code'),
    makeGroup('s3', 'EUR'),
  ]);
  assert.deepEqual(cartCurrencies(cart), ['USD', 'EUR']);
  const groups = groupCartTotalsByCurrency(cart);
  assert.equal(groups.length, 2);
  assert.equal(groups[0]!.currency, 'USD');
});

test('single-currency rollup matches the raw cross-store sums exactly', () => {
  // The invariant that lets callers keep today's global summary when the
  // cart is single-currency: grouping must not change the numbers.
  const cart = cartOf([
    makeGroup('s1', 'USD', { subtotalCents: 1000, discountCents: 100, shippingCents: 50, taxCents: 25, totalCents: 975 }),
    makeGroup('s2', 'USD', { subtotalCents: 2000, discountCents: 0, shippingCents: 0, taxCents: 60, totalCents: 2060 }),
  ]);
  const groups = groupCartTotalsByCurrency(cart, { s2: 60 });
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.subtotalCents, 3000);
  assert.equal(groups[0]!.discountCents, 100);
  assert.equal(groups[0]!.shippingCents, 50);
  assert.equal(groups[0]!.taxCents, 85);
  assert.equal(groups[0]!.totalCents, 3035);
  assert.equal(groups[0]!.promoCents, 60);
  assert.equal(groups[0]!.netTotalCents, 2975);
});
