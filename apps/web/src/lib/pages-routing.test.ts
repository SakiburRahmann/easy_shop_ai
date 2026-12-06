import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeSegments,
  parseStorePath,
  resolveOrderAssetCandidates,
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
