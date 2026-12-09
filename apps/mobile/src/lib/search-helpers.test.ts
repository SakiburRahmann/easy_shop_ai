import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMobileFacetsQuery,
  buildMobileSearchQuery,
  formatFacetCountLabel,
  buildSemanticFallbackNotice,
  formatPriceBucketLabel,
  isSemanticFallbackResults,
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

test('isSemanticFallbackResults mirrors the #242 web contract exactly', () => {
  assert.equal(isSemanticFallbackResults('zzxq qqzz', { semantic: true }), true);
  assert.equal(isSemanticFallbackResults('  headphones  ', { semantic: true }), true, 'trimmed query counts');
  assert.equal(isSemanticFallbackResults('headphones', { semantic: false }), false, 'lexical hit never trips it');
  assert.equal(isSemanticFallbackResults('headphones', undefined), false, 'missing meta never trips it');
  assert.equal(isSemanticFallbackResults('', { semantic: true }), false, 'empty query = facet browsing, never trips');
  assert.equal(isSemanticFallbackResults('   ', { semantic: true }), false, 'whitespace query = facet browsing');
  assert.equal(isSemanticFallbackResults(null, { semantic: true }), false);
  assert.equal(isSemanticFallbackResults(undefined, null), false);
});

test('buildSemanticFallbackNotice names the query and the fallback honestly', () => {
  const notice = buildSemanticFallbackNotice('  zzxq  ');
  assert.ok(notice.includes('zzxq'), 'notice must echo the query');
  assert.ok(notice.includes('No exact matches'), 'notice must admit the miss');
  assert.ok(notice.includes('closest matches'), 'notice must explain the fallback');
  assert.equal(buildSemanticFallbackNotice('headphones').includes('headphones'), true);
});
