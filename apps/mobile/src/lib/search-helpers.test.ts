import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMobileFacetsQuery,
  buildMobileSearchQuery,
  formatFacetCountLabel,
  formatPriceBucketLabel,
  shouldFetchSuggestions,
} from './search-helpers';

test('shouldFetchSuggestions enforces the 2-character API minimum after trimming', () => {
  assert.equal(shouldFetchSuggestions(''), false);
  assert.equal(shouldFetchSuggestions(' a '), false);
  assert.equal(shouldFetchSuggestions('au'), true);
  assert.equal(shouldFetchSuggestions('  headphones  '), true);
});

test('buildMobileSearchQuery serializes active filters cleanly and omits empty fields', () => {
  const qs = buildMobileSearchQuery({
    q: '  headphones  ',
    categoryId: 'electronics-tech',
    subcategoryId: 'audio',
    minPriceCents: 2500,
    maxPriceCents: 10000,
    minRating: 4.5,
    sort: 'top_rated',
  });
  const params = new URLSearchParams(qs);
  assert.equal(params.get('q'), 'headphones');
  assert.equal(params.get('categoryId'), 'electronics-tech');
  assert.equal(params.get('subcategoryId'), 'audio');
  assert.equal(params.get('minPriceCents'), '2500');
  assert.equal(params.get('maxPriceCents'), '10000');
  assert.equal(params.get('minRating'), '4.5');
  assert.equal(params.get('sort'), 'top_rated');
  assert.equal(params.get('limit'), '30');
  assert.equal(params.has('fulfillmentType'), false);
});

test('buildMobileFacetsQuery excludes category filters so sibling counts remain intact', () => {
  const qs = buildMobileFacetsQuery({
    q: 'lamp',
    fulfillmentType: 'physical',
    maxPriceCents: 5000,
    minRating: 4,
  });
  const params = new URLSearchParams(qs);
  assert.equal(params.get('q'), 'lamp');
  assert.equal(params.get('fulfillmentType'), 'physical');
  assert.equal(params.get('maxPriceCents'), '5000');
  assert.equal(params.get('minRating'), '4');
});

test('formatFacetCountLabel and formatPriceBucketLabel produce readable chip text', () => {
  assert.equal(formatFacetCountLabel('Electronics', 14), 'Electronics (14)');
  assert.equal(formatFacetCountLabel('Electronics', undefined), 'Electronics');
  assert.equal(
    formatPriceBucketLabel({ label: 'under_$25', minPriceCents: 0, maxPriceCents: 2500 }),
    'Under $25'
  );
  assert.equal(
    formatPriceBucketLabel({ label: '$25_to_$50', minPriceCents: 2500, maxPriceCents: 5000 }),
    '$25-$50'
  );
  assert.equal(
    formatPriceBucketLabel({ label: '$250_and_up', minPriceCents: 25000, maxPriceCents: null }),
    '$250+'
  );
});
