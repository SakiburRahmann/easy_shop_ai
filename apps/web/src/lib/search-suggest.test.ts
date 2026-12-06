import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasAnySuggestions,
  normalizeSuggestQuery,
  shouldFetchSuggestions,
} from './search-suggest';

test('normalizeSuggestQuery collapses spaces and requires at least 2 characters', () => {
  assert.equal(normalizeSuggestQuery('   audio   gear  '), 'audio gear');
  assert.equal(shouldFetchSuggestions(' '), false);
  assert.equal(shouldFetchSuggestions('a'), false);
  assert.equal(shouldFetchSuggestions('au'), true);
});

test('hasAnySuggestions distinguishes empty and populated suggestion payloads', () => {
  assert.equal(hasAnySuggestions(null), false);
  assert.equal(hasAnySuggestions({ products: [], stores: [] }), false);
  assert.equal(
    hasAnySuggestions({
      products: [
        {
          id: 'p1',
          slug: 'p1',
          title: 'Headphones',
          brand: 'SonicLabs',
          priceCents: 4800,
          image: null,
        },
      ],
      stores: [],
    }),
    true
  );
  assert.equal(
    hasAnySuggestions({
      products: [],
      stores: [
        {
          id: 's1',
          slug: 'soniclabs',
          name: 'SonicLabs',
          tagline: 'Audio',
          logoUrl: null,
          productCount: 3,
        },
      ],
    }),
    true
  );
});
