import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProductSeoMetadata,
  buildStoreSeoMetadata,
  normalizeSegments,
  parseStorePath,
  resolveOrderAssetCandidates,
  resolvePagesApiOrigin,
  resolveProductAssetCandidates,
  resolveSellerAssetCandidates,
  resolveStoreAssetCandidates,
} from './pages-routing';

test('normalizeSegments handles arrays, strings, and empty values cleanly', () => {
  assert.deepEqual(normalizeSegments(['editor']), ['editor']);
  assert.deepEqual(normalizeSegments('atelier-kuro/about'), ['atelier-kuro', 'about']);
  assert.deepEqual(normalizeSegments(undefined), []);
});

test('resolveSellerAssetCandidates serves extensionless /seller/editor first without 308 loop', () => {
  assert.equal(resolveSellerAssetCandidates(['editor'])[0], '/seller/editor');
  assert.equal(resolveSellerAssetCandidates(['1111-store-id'])[0], '/seller');
  assert.equal(resolveSellerAssetCandidates([])[0], '/seller');
});

test('store, product, and order asset candidates avoid .html first lookup', () => {
  assert.equal(resolveStoreAssetCandidates('atelier-kuro')[0], '/store');
  assert.equal(resolveProductAssetCandidates('anc-headphones')[0], '/product/index');
  assert.equal(resolveOrderAssetCandidates('order')[0], '/order');
  assert.equal(resolveOrderAssetCandidates('orders')[0], '/orders');
});

test('parseStorePath resolves both /store/:slug and optional /store/:slug/:pageSlug', () => {
  assert.deepEqual(parseStorePath('/store/atelier-kuro'), {
    slug: 'atelier-kuro',
    pageSlug: 'home',
  });
  assert.deepEqual(parseStorePath('/store/atelier-kuro/about'), {
    slug: 'atelier-kuro',
    pageSlug: 'about',
  });
  assert.deepEqual(parseStorePath('/store', 'sonic-labs', 'faq'), {
    slug: 'sonic-labs',
    pageSlug: 'faq',
  });
});

test('resolvePagesApiOrigin strips trailing slashes and /api/v1', () => {
  assert.equal(
    resolvePagesApiOrigin({ API_URL: 'https://api.example.com/api/v1/' }),
    'https://api.example.com'
  );
  assert.equal(
    resolvePagesApiOrigin({ NEXT_PUBLIC_API_URL: 'https://custom.workers.dev/' }),
    'https://custom.workers.dev'
  );
  assert.equal(
    resolvePagesApiOrigin({}),
    'https://easyshop-api.easyshop-api.workers.dev'
  );
});

test('buildStoreSeoMetadata generates subpage-aware title, ogUrl and description', () => {
  const home = buildStoreSeoMetadata({
    slug: 'atelier-kuro',
    pageSlug: 'home',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: {
      name: 'Atelier Kuro',
      tagline: 'Sculpted essentials',
      seoTitle: 'Atelier Kuro Studio',
      seoDescription: 'Modern wardrobe pieces',
    },
  });
  assert.equal(home.title, 'Atelier Kuro Studio');
  assert.equal(home.description, 'Modern wardrobe pieces');
  assert.equal(home.ogUrl, 'https://easyshopai.pages.dev/store/atelier-kuro');

  const faq = buildStoreSeoMetadata({
    slug: 'atelier-kuro',
    pageSlug: 'faq',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: { name: 'Atelier Kuro', tagline: 'Sculpted essentials' },
  });
  assert.equal(faq.title, 'FAQ — Atelier Kuro | EasyShop AI');
  assert.equal(faq.ogUrl, 'https://easyshopai.pages.dev/store/atelier-kuro/faq');
});

test('buildProductSeoMetadata emits Product JSON-LD with escaped angles', () => {
  const meta = buildProductSeoMetadata({
    slug: 'anc-headphones',
    siteOrigin: 'https://easyshopai.pages.dev',
    product: {
      title: 'Studio <ANC> Headphones',
      subtitle: 'Lossless wireless audio',
      priceCents: 19900,
      stockQty: 5,
      trackInventory: true,
      brand: 'SonicLabs',
      ratingAvg: 4.8,
      ratingCount: 12,
      storeCurrency: 'EUR',
    },
  });
  assert.equal(meta.title, 'Studio <ANC> Headphones — EasyShop AI');
  assert.equal(meta.description, 'Lossless wireless audio');
  assert.ok(!meta.jsonLd.includes('<'));
  const parsed = JSON.parse(meta.jsonLd.replace(/\\u003c/g, '<'));
  assert.equal(parsed['@type'], 'Product');
  assert.equal(parsed.offers.priceCurrency, 'EUR');
  assert.equal(parsed.offers.price, '199.00');
});
