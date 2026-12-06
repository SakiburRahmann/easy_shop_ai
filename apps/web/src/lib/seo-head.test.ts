import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProductJsonLd, type SeoProduct } from './seo-head';

function product(overrides: Partial<SeoProduct> = {}): SeoProduct {
  return {
    id: '22222222-2222-4222-8222-222222222201',
    title: 'ANC Studio Wireless Headphones',
    subtitle: 'Flagship noise cancelling',
    description: 'Studio-grade wireless headphones with adaptive noise cancelling.',
    brand: 'SonicLabs',
    sku: 'SL-ANC-01',
    slug: 'anc-studio-wireless-headphones',
    images: ['https://images.unsplash.com/photo-1', 'https://images.unsplash.com/photo-2'],
    priceCents: 12999,
    stockQty: 7,
    trackInventory: true,
    ratingAvg: 4.75,
    ratingCount: 12,
    storeName: 'SonicLabs Audio',
    storeSlug: 'soniclabs-audio',
    fulfillmentType: 'physical',
    ...overrides,
  };
}

test('buildProductJsonLd emits price, availability, brand, seller, and rating', () => {
  const ld = buildProductJsonLd(product(), { currency: 'usd' }) as Record<string, any>;
  assert.equal(ld['@type'], 'Product');
  assert.equal(ld.name, 'ANC Studio Wireless Headphones');
  const offer = ld.offers as Record<string, any>;
  assert.equal(offer.price, '129.99');
  assert.equal(offer.priceCurrency, 'USD');
  assert.equal(offer.availability, 'https://schema.org/InStock');
  assert.equal(ld.brand.name, 'SonicLabs');
  assert.equal(ld.seller.name, 'SonicLabs Audio');
  assert.equal(ld.aggregateRating.ratingValue, 4.8);
  assert.equal(ld.aggregateRating.reviewCount, 12);
  assert.equal(ld.image.length, 2);
});

test('out-of-stock tracked inventory maps to OutOfStock; digital and untracked stay InStock', () => {
  const out = buildProductJsonLd(product({ stockQty: 0 })) as Record<string, any>;
  assert.equal(out.offers.availability, 'https://schema.org/OutOfStock');
  const digital = buildProductJsonLd(product({ fulfillmentType: 'digital', stockQty: 0 })) as Record<string, any>;
  assert.equal(digital.offers.availability, 'https://schema.org/InStock');
  const untracked = buildProductJsonLd(product({ trackInventory: false, stockQty: 0 })) as Record<string, any>;
  assert.equal(untracked.offers.availability, 'https://schema.org/InStock');
});

test('no aggregateRating before reviews exist; empty brand falls back to seller only', () => {
  const ld = buildProductJsonLd(product({ ratingCount: 0, ratingAvg: 0, brand: '' })) as Record<string, any>;
  assert.equal('aggregateRating' in ld, false);
  assert.equal('brand' in ld, false);
  assert.equal(ld.seller.name, 'SonicLabs Audio');
});

test('offer url is absolute when origin and path are provided', () => {
  const ld = buildProductJsonLd(product(), {
    origin: 'https://easyshopai.pages.dev',
    urlPath: '/product/anc-studio-wireless-headphones',
  }) as Record<string, any>;
  assert.equal(ld.offers.url, 'https://easyshopai.pages.dev/product/anc-studio-wireless-headphones');
});

test('missing sku falls back to product id and odd currency values stay safe', () => {
  const ld = buildProductJsonLd(product({ sku: undefined }), {}) as Record<string, any>;
  assert.equal(ld.sku, '22222222-2222-4222-8222-222222222201');
  assert.equal(ld.offers.priceCurrency, 'USD');
});
