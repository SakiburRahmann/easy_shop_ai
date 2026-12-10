import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProductJsonLd, buildStoreJsonLd, buildStoresJsonLd, type SeoProduct, type SeoStore } from './seo-head';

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

function store(overrides: Partial<SeoStore> = {}): SeoStore {
  return {
    slug: 'soniclabs-audio',
    name: 'SonicLabs Audio',
    tagline: 'Studio-grade sound for creators',
    description: 'Boutique audio store specialising in headphones and microphones.',
    ratingAvg: 4.75,
    ratingCount: 12,
    ...overrides,
  };
}

test('buildStoresJsonLd emits ItemList with positions, absolute store urls, and total', () => {
  const ld = buildStoresJsonLd([store(), store({ slug: 'atlas-gear', name: 'Atlas Gear' })], {
    origin: 'https://easyshopai.pages.dev',
    total: 57,
  }) as Record<string, any>;
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld['@context'], 'https://schema.org');
  assert.equal(ld.numberOfItems, 57);
  assert.equal(ld.itemListElement.length, 2);
  const first = ld.itemListElement[0] as Record<string, any>;
  assert.equal(first['@type'], 'ListItem');
  assert.equal(first.position, 1);
  assert.equal(first.item['@type'], 'Store');
  assert.equal(first.item.name, 'SonicLabs Audio');
  assert.equal(first.item.url, 'https://easyshopai.pages.dev/store/soniclabs-audio');
  const second = ld.itemListElement[1] as Record<string, any>;
  assert.equal(second.position, 2);
  assert.equal(second.item.url, 'https://easyshopai.pages.dev/store/atlas-gear');
});

test('store ratings map to AggregateRating and zero-rating stores omit it; description prefers tagline', () => {
  const ld = buildStoresJsonLd([
    store(),
    store({ slug: 'new-shop', name: 'New Shop', ratingAvg: 0, ratingCount: 0 }),
  ]) as Record<string, any>;
  assert.equal(ld.itemListElement[0].item.aggregateRating.ratingValue, 4.8);
  assert.equal(ld.itemListElement[0].item.aggregateRating.reviewCount, 12);
  assert.equal('aggregateRating' in ld.itemListElement[1].item, false);
  assert.equal(ld.itemListElement[0].item.description, 'Studio-grade sound for creators');
});

test('empty tagline falls back to description; no origin omits urls; default total is list length', () => {
  const ld = buildStoresJsonLd([store({ tagline: '' })]) as Record<string, any>;
  assert.equal(ld.numberOfItems, 1);
  assert.equal(ld.itemListElement[0].item.description, 'Boutique audio store specialising in headphones and microphones.');
  assert.equal('url' in ld.itemListElement[0].item, false);
});

test('ratings above the 5 ceiling clamp; empty list stays a valid ItemList', () => {
  const ld = buildStoresJsonLd([store({ ratingAvg: 5.4, ratingCount: 3 })]) as Record<string, any>;
  assert.equal(ld.itemListElement[0].item.aggregateRating.ratingValue, 5);
  const empty = buildStoresJsonLd([]) as Record<string, any>;
  assert.equal(empty['@type'], 'ItemList');
  assert.equal(empty.numberOfItems, 0);
  assert.deepEqual(empty.itemListElement, []);
});


test('buildStoreJsonLd emits Store + BreadcrumbList graph and optional FAQPage', () => {
  const homeLd = buildStoreJsonLd({
    slug: 'nordic-hearth',
    name: 'Nordic Hearth',
    description: 'Sculptural lighting & stoneware',
    coverUrl: 'https://images.unsplash.com/photo-1.jpg',
    ratingAvg: 4.9,
    ratingCount: 14,
    origin: 'https://easyshopai.pages.dev',
  }) as { '@context': string; '@graph': Array<Record<string, any>> };

  assert.equal(homeLd['@context'], 'https://schema.org');
  assert.equal(homeLd['@graph'].length, 2);
  const storeNode = homeLd['@graph'][0]!;
  assert.equal(storeNode['@type'], 'Store');
  assert.equal(storeNode.url, 'https://easyshopai.pages.dev/store/nordic-hearth');
  assert.equal(storeNode.aggregateRating.ratingValue, 4.9);
  const crumbs = homeLd['@graph'][1]!;
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.length, 3);

  const faqLd = buildStoreJsonLd({
    slug: 'nordic-hearth',
    name: 'Nordic Hearth',
    pageSlug: 'faq',
    pageTitle: 'FAQ',
    origin: 'https://easyshopai.pages.dev',
    faqItems: [{ question: 'Shipping speed?', answer: '1-2 business days.' }],
  }) as { '@graph': Array<Record<string, any>> };
  assert.equal(faqLd['@graph'].length, 3);
  assert.equal(faqLd['@graph'][1]!.itemListElement.length, 4);
  assert.equal(faqLd['@graph'][2]!['@type'], 'FAQPage');
  assert.equal(faqLd['@graph'][2]!.mainEntity[0].name, 'Shipping speed?');
});
