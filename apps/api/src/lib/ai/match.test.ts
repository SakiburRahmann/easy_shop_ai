import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPlatformAiMatches } from './match.js';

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
