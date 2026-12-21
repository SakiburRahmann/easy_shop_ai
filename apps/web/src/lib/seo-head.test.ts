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

test('buildStoreJsonLd carries seller-configured business info only (migrations 2023/2024)', () => {
  const ld = node(
    (() => {
      return buildStoreJsonLd({
        slug: 'nordic-hearth',
        name: 'Nordic Hearth',
        origin: 'https://easyshopai.pages.dev',
        phone: '+8801712345678',
        addressText: 'House 12, Road 5, Dhanmondi, Dhaka 1205',
        addressLat: 23.810332,
        addressLng: 90.412518,
        openingHours: [
          { day: 1, closed: false, open: '09:00', close: '18:00' },
          { day: 0, closed: true },
          { day: 6, closed: false, open: '25:00', close: '26:00' }, // malformed -> dropped
        ],
      });
    })()
  );
  const graph = nodes(ld['@graph']);
  const storeNode = node(graph[0]);
  assert.equal(storeNode['@type'], 'Store');
  assert.equal(storeNode.telephone, '+8801712345678');
  const address = node(storeNode.address);
  assert.equal(address['@type'], 'PostalAddress');
  assert.equal(address.streetAddress, 'House 12, Road 5, Dhanmondi, Dhaka 1205');
  const geo = node(storeNode.geo);
  assert.equal(geo['@type'], 'GeoCoordinates');
  assert.equal(geo.latitude, 23.810332);
  assert.equal(geo.longitude, 90.412518);
  const spec = nodes(storeNode.openingHoursSpecification);
  assert.equal(spec.length, 1, 'malformed and closed-only rows never enter the schema.org graph');
  assert.deepEqual(spec[0], {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: 'https://schema.org/Monday',
    opens: '09:00',
    closes: '18:00',
  });

  // An unconfigured store emits NONE of the business-info properties —
  // omit, never invent (schema.org penalizes fabricated local-business data).
  const bare = node(
    buildStoreJsonLd({
      slug: 'nordic-hearth',
      name: 'Nordic Hearth',
      origin: 'https://easyshopai.pages.dev',
    })
  );
  const bareStore = node(nodes(bare['@graph'])[0]);
  assert.equal('telephone' in bareStore, false);
  assert.equal('address' in bareStore, false);
  assert.equal('geo' in bareStore, false);
  assert.equal('openingHoursSpecification' in bareStore, false);
});

test('buildStoreJsonLd emits a BlogPosting node and deeper breadcrumbs for an open post (migration 2026)', () => {
  const ld = node(
    buildStoreJsonLd({
      slug: 'atelier-kuro',
      name: 'Atelier Kuro',
      tagline: 'Quiet essentials',
      pageSlug: 'blog',
      pageTitle: 'Studio Notes',
      origin: 'https://easyshopai.pages.dev',
      post: {
        slug: 'studio-notes',
        title: 'Studio Notes',
        excerpt: 'How the release came together',
        coverUrl: 'https://img.example/cover.jpg',
        publishedAt: '2026-12-10T09:00:00+00:00',
        updatedAt: '2026-12-11T09:00:00+00:00',
      },
    })
  );
  const graph = nodes(ld['@graph']);
  assert.equal(graph.length, 3, 'Store + BreadcrumbList + BlogPosting');
  const crumbs = nodes(node(graph[1]).itemListElement);
  assert.equal(crumbs.length, 5, 'Marketplace -> Stores -> Store -> Blog -> Post');
  assert.equal(node(crumbs[3]).name, 'Studio Notes');
  const posting = node(graph[2]);
  assert.equal(posting['@type'], 'BlogPosting');
  assert.equal(posting.headline, 'Studio Notes');
  assert.equal(posting.datePublished, '2026-12-10T09:00:00.000Z');
  assert.equal(posting.dateModified, '2026-12-11T09:00:00.000Z');
  assert.equal(node(posting.mainEntityOfPage)['@id'], 'https://easyshopai.pages.dev/store/atelier-kuro/blog/studio-notes');
});

test('buildStoreJsonLd omits the BlogPosting node for the blog LISTING and for invalid dates', () => {
  const listingLd = node(
    buildStoreJsonLd({
      slug: 'atelier-kuro',
      name: 'Atelier Kuro',
      pageSlug: 'blog',
      pageTitle: 'Blog',
      origin: 'https://easyshopai.pages.dev',
    })
  );
  const listingGraph = nodes(listingLd['@graph']);
  assert.equal(listingGraph.length, 2, 'listing ships Store + BreadcrumbList only');
  assert.equal(nodes(node(listingGraph[1]).itemListElement).length, 4);

  const badDateLd = node(
    buildStoreJsonLd({
      slug: 'atelier-kuro',
      name: 'Atelier Kuro',
      pageSlug: 'blog',
      pageTitle: 'Ghost post',
      origin: 'https://easyshopai.pages.dev',
      post: { slug: 'ghost', title: 'Ghost', publishedAt: 'not-a-date', updatedAt: null },
    })
  );
  const ghostGraph = nodes(badDateLd['@graph']);
  const ghostPosting = node(ghostGraph[2]);
  assert.equal(ghostPosting.datePublished, undefined, 'an unparseable date is omitted, never invented');
  assert.equal(ghostPosting.dateModified, undefined);
});
