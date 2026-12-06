import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductDTO } from '@easyshop/shared';
import {
  filterStudioCatalogProducts,
  filterStudioCollections,
  formatCatalogCounter,
  pageHasSectionType,
} from './studio-catalog-helpers';

const SAMPLE_PRODUCTS = [
  { id: '1', title: 'Merino Wool Coat', subtitle: 'Winter tailoring', tags: ['outerwear'] },
  { id: '2', title: 'Canvas Folio', subtitle: 'Waxed cotton bag', tags: ['accessories'] },
] as unknown as ProductDTO[];

test('filterStudioCatalogProducts matches title, subtitle, and tags case-insensitively', () => {
  assert.equal(filterStudioCatalogProducts(SAMPLE_PRODUCTS, '').length, 2);
  assert.equal(filterStudioCatalogProducts(SAMPLE_PRODUCTS, 'merino').map((p) => p.id).join(','), '1');
  assert.equal(filterStudioCatalogProducts(SAMPLE_PRODUCTS, 'ACCESSORIES').map((p) => p.id).join(','), '2');
});

test('filterStudioCollections filters collections cleanly', () => {
  const cols = [
    { id: 'c1', title: 'Signature Edit', slug: 'sig', description: 'Core garments' },
    { id: 'c2', title: 'Leather Goods', slug: 'leather', description: 'Bags & belts' },
  ];
  assert.equal(filterStudioCollections(cols, 'bags').length, 1);
  assert.equal(filterStudioCollections(cols, 'bags')[0]?.id, 'c2');
});

test('pageHasSectionType detects visible matching section types only', () => {
  assert.equal(
    pageHasSectionType({ sections: [{ id: 's1', type: 'featured_products', visible: true }] as never }, 'featured_products'),
    true,
  );
  assert.equal(
    pageHasSectionType({ sections: [{ id: 's1', type: 'featured_products', visible: false }] as never }, 'featured_products'),
    false,
  );
});

test('formatCatalogCounter produces readable total and filtered labels', () => {
  assert.equal(formatCatalogCounter(14, 14, ''), '14 SKUs');
  assert.equal(formatCatalogCounter(1, 1, ' '), '1 SKU');
  assert.equal(formatCatalogCounter(2, 14, 'wool'), '2 of 14 matching "wool"');
});
