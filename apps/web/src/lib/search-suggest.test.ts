import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenSuggestOptions,
  hasAnySuggestions,
  normalizeSuggestPayload,
  normalizeSuggestQuery,
  shouldFetchSuggestions,
  stepSuggestIndex,
  suggestStatusMessage,
} from './search-suggest';

test('normalizeSuggestQuery collapses spaces, strips PostgREST delimiters, and bounds length', () => {
  assert.equal(normalizeSuggestQuery('  anc, (headphones)\\ '), 'anc headphones');
  assert.equal(normalizeSuggestQuery('a'.repeat(80)).length, 60);
  assert.equal(shouldFetchSuggestions(' '), false);
  assert.equal(shouldFetchSuggestions('a'), false);
  assert.equal(shouldFetchSuggestions('he'), true);
});

test('normalizeSuggestPayload filters malformed entries and preserves product/store metadata', () => {
  const normalized = normalizeSuggestPayload({
    products: [
      {
        id: 'p1',
        slug: 'anc-headphones',
        title: 'SonicPro ANC',
        brand: 'SonicLabs',
        priceCents: 4800,
        image: 'https://cdn.example.test/anc.jpg',
        storeName: 'SonicLabs Audio',
      },
      { id: '', slug: 'broken', title: 'Missing ID' },
    ],
    stores: [
      {
        id: 's1',
        slug: 'atelier-kuro',
        name: 'Atelier Kuro',
        tagline: 'Architectural goods',
        logoUrl: null,
        productCount: 4,
      },
    ],
  });

  assert.equal(normalized.products.length, 1);
  assert.equal(normalized.products[0]?.storeName, 'SonicLabs Audio');
  assert.equal(normalized.stores.length, 1);
  assert.equal(hasAnySuggestions(normalized), true);
  assert.equal(hasAnySuggestions({ products: [], stores: [] }), false);

  const flat = flattenSuggestOptions(normalized);
  assert.deepEqual(
    flat.map((item) => item.href),
    ['/product/anc-headphones', '/store/atelier-kuro'],
  );
});

test('stepSuggestIndex wraps cleanly across bounds', () => {
  assert.equal(stepSuggestIndex(-1, 1, 3), 0);
  assert.equal(stepSuggestIndex(-1, -1, 3), 2);
  assert.equal(stepSuggestIndex(2, 1, 3), 0);
  assert.equal(stepSuggestIndex(0, -1, 3), 2);
  assert.equal(stepSuggestIndex(0, 1, 0), -1);
});

test('suggestStatusMessage announces count, searching state, then settled empty state', () => {
  // Results (and stale results still rendered while a new fetch is in flight)
  // always announce the count — never a "searching" regression.
  assert.equal(suggestStatusMessage(false, 2), '2 suggestions available');
  assert.equal(suggestStatusMessage(true, 2), '2 suggestions available');
  assert.equal(suggestStatusMessage(true, 1), '1 suggestion available');
  // First-load state: nothing rendered yet.
  assert.equal(suggestStatusMessage(true, 0), 'Searching catalog…');
  // Settled zero-result state.
  assert.equal(suggestStatusMessage(false, 0), 'No suggestions available');
});
