import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDiscountPercent,
  getSingleCardBadge,
  clearSearchFiltersPath,
  countActiveSearchFilters,
} from './discovery-helpers';

test('computeDiscountPercent computes rounded savings percentage cleanly', () => {
  assert.equal(computeDiscountPercent(4800, 6900), 30);
  assert.equal(computeDiscountPercent(1000, 1000), null);
  assert.equal(computeDiscountPercent(1200, 1000), null);
  assert.equal(computeDiscountPercent(1200, null), null);
  assert.equal(computeDiscountPercent(999, 1000), null); // < 0.5% rounds to 0 -> null
});

test('getSingleCardBadge returns at most one concise badge without sandwiching', () => {
  assert.deepEqual(
    getSingleCardBadge({ priceCents: 4900, compareAtPriceCents: 7900, fulfillmentType: 'digital' }),
    { label: 'Save 38%', tone: 'red' },
  );
  assert.deepEqual(
    getSingleCardBadge({ priceCents: 9500, compareAtPriceCents: null, fulfillmentType: 'service' }),
    { label: 'Bookable service', tone: 'slate' },
  );
  assert.equal(
    getSingleCardBadge({ priceCents: 5400, compareAtPriceCents: null, fulfillmentType: 'physical' }),
    null,
  );
});

test('countActiveSearchFilters counts price range as one filter and ignores empty values', () => {
  assert.equal(countActiveSearchFilters({}), 0);
  assert.equal(
    countActiveSearchFilters({
      q: 'headphones',
      categoryId: 'electronics-tech',
      minPriceCents: '2500',
      maxPriceCents: '10000',
      minRating: '4',
    }),
    4,
  );
});

test('clearSearchFiltersPath keeps the query and drops every filter', () => {
  assert.equal(clearSearchFiltersPath('ANC headphones'), '/search?q=ANC%20headphones');
  assert.equal(clearSearchFiltersPath('  chair '), '/search?q=chair');
  assert.equal(clearSearchFiltersPath(''), '/search');
  assert.equal(clearSearchFiltersPath(null), '/search');
  assert.equal(clearSearchFiltersPath(undefined), '/search');
});
