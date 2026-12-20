import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProductJsonLd, buildStoreJsonLd, buildStoresJsonLd, type SeoProduct, type SeoStore } from './seo-head';

/**
 * The JSON-LD builders declare `Record<string, unknown>` returns; these
 * helpers narrow a node (or node list) the assertions are about to read,
 * so a structurally wrong builder change fails loudly instead of reading
 * `undefined` through an `any` blind spot.
 */
function node(v: unknown): Record<string, unknown> {
  assert.ok(v !== null && typeof v === 'object' && !Array.isArray(v), 'expected a JSON-LD node');
  return v as Record<string, unknown>;
}
function nodes(v: unknown): Record<string, unknown>[] {
  assert.ok(Array.isArray(v), 'expected a JSON-LD node list');
  return v as Record<string, unknown>[];
}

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
  const ld = buildProductJsonLd(product(), { currency: 'usd' });
  assert.equal(ld['@type'], 'Product');
  assert.equal(ld.name, 'ANC Studio Wireless Headphones');
  const offer = node(ld.offers);
  assert.equal(offer.price, '129.99');
  assert.equal(offer.priceCurrency, 'USD');
  assert.equal(offer.availability, 'https://schema.org/InStock');
  assert.equal(node(ld.brand).name, 'SonicLabs');
  assert.equal(node(ld.seller).name, 'SonicLabs Audio');
  const rating = node(ld.aggregateRating);
  assert.equal(rating.ratingValue, 4.8);
  assert.equal(rating.reviewCount, 12);
  assert.equal(nodes(ld.image).length, 2);
});

test('out-of-stock tracked inventory maps to OutOfStock; digital and untracked stay InStock', () => {
  const out = buildProductJsonLd(product({ stockQty: 0 }));
  assert.equal(node(out.offers).availability, 'https://schema.org/OutOfStock');
  const digital = buildProductJsonLd(product({ fulfillmentType: 'digital', stockQty: 0 }));
  assert.equal(node(digital.offers).availability, 'https://schema.org/InStock');
  const untracked = buildProductJsonLd(product({ trackInventory: false, stockQty: 0 }));
  assert.equal(node(untracked.offers).availability, 'https://schema.org/InStock');
});

test('no aggregateRating before reviews exist; empty brand falls back to seller only', () => {
  const ld = buildProductJsonLd(product({ ratingCount: 0, ratingAvg: 0, brand: '' }));
  assert.equal('aggregateRating' in ld, false);
  assert.equal('brand' in ld, false);
  assert.equal(node(ld.seller).name, 'SonicLabs Audio');
});

test('offer url is absolute when origin and path are provided', () => {
  const ld = buildProductJsonLd(product(), {
    origin: 'https://easyshopai.pages.dev',
    urlPath: '/product/anc-studio-wireless-headphones',
  });
  assert.equal(node(ld.offers).url, 'https://easyshopai.pages.dev/product/anc-studio-wireless-headphones');
});

test('missing sku falls back to product id and odd currency values stay safe', () => {
  const ld = buildProductJsonLd(product({ sku: undefined }), {});
  assert.equal(ld.sku, '22222222-2222-4222-8222-222222222201');
  assert.equal(node(ld.offers).priceCurrency, 'USD');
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
  });
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld['@context'], 'https://schema.org');
  assert.equal(ld.numberOfItems, 57);
  const elements = nodes(ld.itemListElement);
  assert.equal(elements.length, 2);
  const first = node(elements[0]);
  assert.equal(first['@type'], 'ListItem');
  assert.equal(first.position, 1);
  const firstItem = node(first.item);
  assert.equal(firstItem['@type'], 'Store');
  assert.equal(firstItem.name, 'SonicLabs Audio');
  assert.equal(firstItem.url, 'https://easyshopai.pages.dev/store/soniclabs-audio');
  const second = node(elements[1]);
  assert.equal(second.position, 2);
  assert.equal(node(second.item).url, 'https://easyshopai.pages.dev/store/atlas-gear');
});

test('store ratings map to AggregateRating and zero-rating stores omit it; description prefers tagline', () => {
  const ld = buildStoresJsonLd([
    store(),
    store({ slug: 'new-shop', name: 'New Shop', ratingAvg: 0, ratingCount: 0 }),
  ]);
  const elements = nodes(ld.itemListElement);
  const firstItem = node(node(elements[0]).item);
  const secondItem = node(node(elements[1]).item);
  const firstRating = node(firstItem.aggregateRating);
  assert.equal(firstRating.ratingValue, 4.8);
  assert.equal(firstRating.reviewCount, 12);
  assert.equal('aggregateRating' in secondItem, false);
  assert.equal(firstItem.description, 'Studio-grade sound for creators');
});

test('empty tagline falls back to description; no origin omits urls; default total is list length', () => {
  const ld = buildStoresJsonLd([store({ tagline: '' })]);
  assert.equal(ld.numberOfItems, 1);
  const firstItem = node(node(nodes(ld.itemListElement)[0]).item);
  assert.equal(firstItem.description, 'Boutique audio store specialising in headphones and microphones.');
  assert.equal('url' in firstItem, false);
});

test('ratings above the 5 ceiling clamp; empty list stays a valid ItemList', () => {
  const ld = buildStoresJsonLd([store({ ratingAvg: 5.4, ratingCount: 3 })]);
  const firstRating = node(node(node(nodes(ld.itemListElement)[0]).item).aggregateRating);
  assert.equal(firstRating.ratingValue, 5);
  const empty = buildStoresJsonLd([]);
  assert.equal(empty['@type'], 'ItemList');
  assert.equal(empty.numberOfItems, 0);
  assert.deepEqual(empty.itemListElement, []);
});


test('buildStoreJsonLd emits Store + BreadcrumbList graph and optional FAQPage', () => {
  const homeLd = node(
    buildStoreJsonLd({
      slug: 'nordic-hearth',
      name: 'Nordic Hearth',
      description: 'Sculptural lighting & stoneware',
      coverUrl: 'https://images.unsplash.com/photo-1.jpg',
      ratingAvg: 4.9,
      ratingCount: 14,
      origin: 'https://easyshopai.pages.dev',
    })
  );

  assert.equal(homeLd['@context'], 'https://schema.org');
  const homeGraph = nodes(homeLd['@graph']);
  assert.equal(homeGraph.length, 2);
  const storeNode = node(homeGraph[0]);
  assert.equal(storeNode['@type'], 'Store');
  assert.equal(storeNode.url, 'https://easyshopai.pages.dev/store/nordic-hearth');
  assert.equal(node(storeNode.aggregateRating).ratingValue, 4.9);
  const crumbs = node(homeGraph[1]);
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(nodes(crumbs.itemListElement).length, 3);

  const faqLd = node(
    buildStoreJsonLd({
      slug: 'nordic-hearth',
      name: 'Nordic Hearth',
      pageSlug: 'faq',
      pageTitle: 'FAQ',
      origin: 'https://easyshopai.pages.dev',
      faqItems: [{ question: 'Shipping speed?', answer: '1-2 business days.' }],
    })
  );
  const faqGraph = nodes(faqLd['@graph']);
  assert.equal(faqGraph.length, 3);
  assert.equal(nodes(node(faqGraph[1]).itemListElement).length, 4);
  const faqNode = node(faqGraph[2]);
  assert.equal(faqNode['@type'], 'FAQPage');
  assert.equal(node(nodes(faqNode.mainEntity)[0]).name, 'Shipping speed?');
});

// ---------------------------------------------------------------------------
// Business info -> Store JSON-LD (OWNER-BIZSITE-PARITY slice 3)
// ---------------------------------------------------------------------------

test('buildStoreJsonLd emits telephone, PostalAddress, openingHoursSpecification and sameAs only when configured', () => {
  const ld = node(
    buildStoreJsonLd({
      slug: 'aroma-craft',
      name: 'Aroma & Craft',
      origin: 'https://easyshopai.pages.dev',
      contactPhone: '+8801712345678',
      addressLine: 'House 12, Road 5, Dhanmondi',
      addressCity: 'Dhaka',
      addressCountry: 'Bangladesh',
      openingHours: [
        { day: 'mon', open: '09:00', close: '18:00' },
        { day: 'sat', open: '10:00', close: '14:00' },
      ],
      socialLinks: { instagram: 'https://instagram.com/aromacraft', youtube: 'https://youtube.com/@aromacraft' },
    })
  );
  const storeNode = node(nodes(ld['@graph'])[0]);
  assert.equal(storeNode['@type'], 'Store');
  assert.equal(storeNode.telephone, '+8801712345678');
  const address = node(storeNode.address);
  assert.equal(address['@type'], 'PostalAddress');
  assert.equal(address.streetAddress, 'House 12, Road 5, Dhanmondi');
  assert.equal(address.addressLocality, 'Dhaka');
  assert.equal(address.addressCountry, 'Bangladesh');
  const specs = nodes(storeNode.openingHoursSpecification);
  assert.equal(specs.length, 2);
  const spec0 = node(specs[0]);
  const spec1 = node(specs[1]);
  assert.equal(spec0['@type'], 'OpeningHoursSpecification');
  assert.equal(spec0.dayOfWeek, 'https://schema.org/Monday');
  assert.equal(spec0.opens, '09:00');
  assert.equal(spec0.closes, '18:00');
  assert.equal(spec1.dayOfWeek, 'https://schema.org/Saturday');
  const sameAs = nodes(storeNode.sameAs as unknown as Record<string, unknown>[]);
  assert.deepEqual(sameAs, ['https://instagram.com/aromacraft', 'https://youtube.com/@aromacraft']);
});

test('buildStoreJsonLd omits business-info nodes entirely when nothing is published', () => {
  const ld = node(
    buildStoreJsonLd({ slug: 'aroma-craft', name: 'Aroma & Craft', origin: 'https://easyshopai.pages.dev' })
  );
  const storeNode = node(nodes(ld['@graph'])[0]);
  for (const key of ['telephone', 'address', 'openingHoursSpecification', 'sameAs']) {
    assert.equal(key in storeNode, false, `${key} must be absent when not configured`);
  }
});

test('buildStoreJsonLd drops malformed business-info entries fail-closed', () => {
  const ld = node(
    buildStoreJsonLd({
      slug: 'aroma-craft',
      name: 'Aroma & Craft',
      origin: 'https://easyshopai.pages.dev',
      contactPhone: 'not-a-phone',
      addressCity: 'Dhaka', // address without a street line must not emit a PostalAddress
      openingHours: [
        { day: 'funday', open: '09:00', close: '18:00' },
        { day: 'mon', open: '18:00', close: '09:00' },
      ],
      socialLinks: { instagram: 'http://instagram.com/a', youtube: 42 as unknown as string },
    })
  );
  const storeNode = node(nodes(ld['@graph'])[0]);
  for (const key of ['telephone', 'address', 'openingHoursSpecification', 'sameAs']) {
    assert.equal(key in storeNode, false, `malformed ${key} must be dropped, not emitted`);
  }
});
