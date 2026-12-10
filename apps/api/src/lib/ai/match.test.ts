import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPlatformAiMatches, normalizePlatformPriceBounds, resolveGroundedSearchQuery } from './match.js';

const stores = [
  { id: 's1', slug: 'soniclabs-audio', name: 'SonicLabs Audio', tagline: 'Studio headphones', category_id: 'electronics', subcategory_id: 'audio', sales_count: 40 },
  { id: 's2', slug: 'atelier-kuro', name: 'Atelier Kuro', tagline: 'Architectural apparel', category_id: 'fashion', subcategory_id: 'menswear', sales_count: 60 },
];

const products = [
  { id: 'p1', store_id: 's1', slug: 'anc-headphones', title: 'ANC Studio Headphones', brand: 'SonicLabs', category_id: 'electronics', subcategory_id: 'audio', price_cents: 4800, sales_count: 95, tags: ['headphones', 'anc'] },
  { id: 'p2', store_id: 's2', slug: 'crimson-sneaker', title: 'Crimson Suede Runner', brand: 'Atelier Kuro', category_id: 'fashion', subcategory_id: 'footwear', price_cents: 16500, sales_count: 50, tags: ['sneaker', 'crimson'] },
];

test('enrichPlatformAiMatches populates matchedProductIds and matchedStoreIds under budget', () => {
  const res = enrichPlatformAiMatches(products, stores, {
    userMessage: 'Show wireless headphones under $50',
    searchQuery: 'headphones',
    maxPriceCents: 5000,
    existingProductIds: [],
    existingStoreIds: [],
  });
  assert.deepEqual(res.matchedProductIds, ['p1']);
  assert.deepEqual(res.matchedStoreIds, ['s1']);
});

test('enrichPlatformAiMatches preserves explicit Gemini IDs when provided', () => {
  const res = enrichPlatformAiMatches(products, stores, {
    userMessage: 'Show sneakers',
    existingProductIds: ['p2'],
    existingStoreIds: ['s2'],
  });
  assert.deepEqual(res.matchedProductIds, ['p2']);
  assert.deepEqual(res.matchedStoreIds, ['s2']);
});


test('normalizePlatformPriceBounds omits zero, negative, non-finite, and inverted bounds', () => {
  assert.deepEqual(normalizePlatformPriceBounds(0, 0), {});
  assert.deepEqual(normalizePlatformPriceBounds(0, 5000), { maxPriceCents: 5000 });
  assert.deepEqual(normalizePlatformPriceBounds(1500, 0), { minPriceCents: 1500 });
  assert.deepEqual(normalizePlatformPriceBounds(9000, 2000), {});
  assert.deepEqual(normalizePlatformPriceBounds(undefined, Number.NaN), {});
});

test('resolveGroundedSearchQuery cleans "top-rated wireless headphones" to a catalog-matching term', () => {
  const realProducts = [
    {
      id: 'p1',
      store_id: 's1',
      slug: 'sonicpro-anc',
      title: 'SonicPro ANC Wireless Headphones',
      brand: 'SonicLabs',
      category_id: 'electronics-tech',
      subcategory_id: 'audio-cameras-gadgets',
      price_cents: 4800,
      sales_count: 95,
      tags: ['wireless', 'headphones'],
    },
  ];
  assert.equal(
    resolveGroundedSearchQuery(realProducts, {
      rawSearchQuery: 'top-rated wireless headphones',
      categoryId: 'electronics-tech',
      subcategoryId: 'audio-cameras-gadgets',
      matchedProductIds: ['p1'],
    }),
    'wireless headphones'
  );
  // If cleaned phrase still doesn't match literally, falls back to matching token
  assert.equal(
    resolveGroundedSearchQuery(realProducts, {
      rawSearchQuery: 'best studio headphones under $100',
      categoryId: 'electronics-tech',
      matchedProductIds: ['p1'],
    }),
    'headphones'
  );
  // If nothing matches substring but valid facet filters exist, omits query instead of forcing 0 results
  assert.equal(
    resolveGroundedSearchQuery(realProducts, {
      rawSearchQuery: 'audiophile gear',
      categoryId: 'electronics-tech',
      matchedProductIds: ['p1'],
    }),
    undefined
  );
});
