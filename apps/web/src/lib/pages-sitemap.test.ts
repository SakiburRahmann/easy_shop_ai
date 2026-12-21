import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRobotsTxt, buildSitemapXml } from './pages-sitemap';

test('buildSitemapXml includes static routes plus deduplicated stores and products', () => {
  const xml = buildSitemapXml({
    siteOrigin: 'https://shop.example.com/',
    stores: [
      { slug: 'atelier-kuro', updatedAt: '2026-12-06T12:00:00Z' },
      { slug: 'atelier-kuro', updatedAt: '2026-12-06T12:00:00Z' },
      { slug: '', updatedAt: null },
    ],
    products: [
      { slug: 'anc-headphones', updatedAt: '2026-12-05T10:00:00Z' },
      { slug: 'ceramic-&-cup', updatedAt: 'invalid-date' },
    ],
  });

  assert.ok(xml.includes('<loc>https://shop.example.com/</loc>'));
  assert.ok(xml.includes('<loc>https://shop.example.com/app</loc>'));
  assert.ok(xml.includes('<loc>https://shop.example.com/store/atelier-kuro</loc>'));
  assert.equal(xml.match(/\/store\/atelier-kuro/g)?.length, 1);
  assert.ok(xml.includes('<lastmod>2026-12-06T12:00:00.000Z</lastmod>'));
  assert.ok(xml.includes('<loc>https://shop.example.com/product/anc-headphones</loc>'));
  assert.ok(xml.includes('<loc>https://shop.example.com/product/ceramic-%26-cup</loc>'));
  assert.ok(!xml.includes('invalid-date'));
});

test('buildRobotsTxt emits disallow rules and dynamic Sitemap URL', () => {
  const txt = buildRobotsTxt('https://custom.easyshop.dev/');
  assert.ok(txt.includes('Disallow: /login'));
  assert.ok(txt.includes('Disallow: /register'));
  assert.ok(txt.includes('Sitemap: https://custom.easyshop.dev/sitemap.xml'));
});

test('buildRobotsTxt Disallows ONLY auth entry pages; private surfaces serve noindex meta', () => {
  const txt = buildRobotsTxt('https://easyshopai.pages.dev');
  // 2026-12-08 SEO audit: blocked + indexable was the worst combo per Google
  // guidance; the noindex meta must be crawlable to be seen. /order /orders
  // /seller (#224) and /cart /checkout /wishlist /account /admin (this PR)
  // are now function-served with noindex,follow; robots.txt allows them.
  assert.ok(txt.includes('Disallow: /login'));
  assert.ok(txt.includes('Disallow: /register'));
  for (const allowed of ['/order', '/orders', '/seller', '/cart', '/checkout', '/wishlist', '/account', '/admin']) {
    assert.ok(!txt.includes('Disallow: ' + allowed), 'must not disallow ' + allowed);
  }
});

test('buildSitemapXml emits blog post URLs under their store (migration 2026)', () => {
  const xml = buildSitemapXml({
    siteOrigin: 'https://easyshopai.pages.dev',
    stores: [{ slug: 'atelier-kuro', updatedAt: '2026-12-01T00:00:00Z' }],
    products: [],
    posts: [
      { storeSlug: 'atelier-kuro', postSlug: 'studio-notes', updatedAt: '2026-12-10T09:00:00Z' },
      { storeSlug: null, postSlug: 'orphan' },
    ],
  });
  assert.ok(xml.includes('<loc>https://easyshopai.pages.dev/store/atelier-kuro/blog/studio-notes</loc>'));
  assert.ok(xml.includes('<lastmod>2026-12-10T09:00:00.000Z</lastmod>'));
  assert.ok(xml.includes('<changefreq>monthly</changefreq>'));
  assert.ok(!xml.includes('orphan'), 'rows without a store slug contribute nothing');
});
