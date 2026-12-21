import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITEMAP_CORE_ROUTES,
  buildSitemapEntries,
  fetchSitemapCollections,
} from './seo-sitemap';
import { DEFAULT_SITE_ORIGIN } from './site-config';

const ORIGIN = 'https://shop.example.com';

test('buildSitemapEntries emits core routes on the given origin in stable order', () => {
  const entries = buildSitemapEntries({ origin: ORIGIN, products: [], stores: [] });
  const coreCount = SITEMAP_CORE_ROUTES.length;
  assert.equal(entries.length, coreCount);
  assert.equal(entries[0]?.url, `${ORIGIN}/`);
  assert.equal(entries[0]?.priority, 1.0);
  assert.equal(entries[1]?.url, `${ORIGIN}/search`);
  // Core route order matches the declaration order exactly.
  entries.slice(0, coreCount).forEach((entry, i) => {
    assert.equal(entry.url, `${ORIGIN}${SITEMAP_CORE_ROUTES[i]!.path}`);
  });
});

test('buildSitemapEntries appends product and store money pages', () => {
  const entries = buildSitemapEntries({
    origin: ORIGIN,
    products: [{ slug: 'anc-headphones', createdAt: '2026-12-01T10:00:00Z' }, { slug: 'wool-coat' }],
    stores: [{ slug: 'atelier-kuro' }],
  });
  const urls = entries.map((e) => e.url);
  assert.ok(urls.includes(`${ORIGIN}/product/anc-headphones`));
  assert.ok(urls.includes(`${ORIGIN}/product/wool-coat`));
  assert.ok(urls.includes(`${ORIGIN}/store/atelier-kuro`));
  const withLastMod = entries.find((e) => e.url.endsWith('anc-headphones'));
  assert.equal(withLastMod?.lastModified, '2026-12-01T10:00:00Z');
});

test('buildSitemapEntries sanitizes slugs: empties, path traversal, duplicates, weird chars', () => {
  const entries = buildSitemapEntries({
    origin: ORIGIN,
    products: [
      { slug: '  ' }, // blank -> dropped
      { slug: '/padded-slug/' }, // trimmed slashes -> kept
      { slug: '../admin' }, // traversal -> dropped
      { slug: 'spaced out' }, // space -> dropped
      { slug: 'dup-slug' },
      { slug: 'dup-slug' }, // duplicate -> dropped
      { slug: undefined }, // missing -> dropped
    ],
    stores: [],
  });
  const urls = entries.filter((e) => e.url.includes('/product/')).map((e) => e.url);
  assert.deepEqual(urls, [`${ORIGIN}/product/padded-slug`, `${ORIGIN}/product/dup-slug`]);
});

test('buildSitemapEntries defaults to the configured production origin', () => {
  const entries = buildSitemapEntries({});
  assert.equal(entries[0]?.url, `${DEFAULT_SITE_ORIGIN}/`);
});

test('fetchSitemapCollections degrades to null on API failure (build never breaks)', async () => {
  const failing = (async () => new Response('offline', { status: 503 })) as unknown as typeof fetch;
  assert.equal(await fetchSitemapCollections(failing, 'https://api.example.com'), null);

  const badShape = (async () =>
    new Response(JSON.stringify({ ok: false }), { status: 200 })) as unknown as typeof fetch;
  assert.equal(await fetchSitemapCollections(badShape, 'https://api.example.com'), null);
});

test('fetchSitemapCollections returns products+stores on success', async () => {
  let calls = 0;
  const okFetch = (async (input: unknown) => {
    calls += 1;
    const url = String((input as { url?: string }).url ?? input);
    const data =
      url.includes('/stores/posts/sitemap')
        ? [{ storeSlug: 'atelier-kuro', postSlug: 'studio-notes', updatedAt: '2026-12-10T09:00:00Z' }]
        : url.includes('/products')
          ? [{ slug: 'anc-headphones', createdAt: '2026-12-01T10:00:00Z' }]
          : [{ slug: 'atelier-kuro' }];
    return new Response(JSON.stringify({ ok: true, data }), { status: 200 });
  }) as unknown as typeof fetch;

  const result = await fetchSitemapCollections(okFetch, 'https://api.example.com');
  assert.equal(calls, 3, 'stores + first product page + blog posts');
  assert.equal(result?.products[0]?.slug, 'anc-headphones');
  assert.equal(result?.stores[0]?.slug, 'atelier-kuro');
  assert.deepEqual(result?.posts, [
    { storeSlug: 'atelier-kuro', postSlug: 'studio-notes', updatedAt: '2026-12-10T09:00:00Z' },
  ]);
});

test('fetchSitemapCollections degrades blog-post enrichment independently (fail-soft per endpoint)', async () => {
  const postsFailing = (async (input: unknown) => {
    const url = String((input as { url?: string }).url ?? input);
    if (url.includes('/stores/posts/sitemap')) {
      return new Response('offline', { status: 503 });
    }
    const data = url.includes('/products') ? [] : [{ slug: 'atelier-kuro' }];
    return new Response(JSON.stringify({ ok: true, data }), { status: 200 });
  }) as unknown as typeof fetch;

  const result = await fetchSitemapCollections(postsFailing, 'https://api.example.com');
  assert.ok(result, 'products/stores enrichment must survive a posts endpoint failure');
  assert.deepEqual(result?.posts, [], 'a posts hiccup degrades to a post-free sitemap');
});
