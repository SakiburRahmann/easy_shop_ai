import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProductSeoMetadata,
  canonicalProductRoutePath,
  buildRouteSeoMetadata,
  buildStoresDirectoryJsonLd,
  buildStorePostSeoMetadata,
  buildStoreSeoMetadata,
  canonicalizeSearchQueryParams,
  DEFAULT_OG_IMAGE_PRODUCT,
  DEFAULT_OG_IMAGE_STORE,
  DEFAULT_STORE_PREVIEW_SLUG,
  normalizeSegments,
  parseStorePath,
  resolveOrderAssetCandidates,
  resolvePagesApiOrigin,
  resolveProductAssetCandidates,
  isFacetedSearchQuery,
  resolveSearchAssetCandidates,
  resolveStaticAssetCandidates,
  resolveSellerAssetCandidates,
  resolveStoreAssetCandidates,
  resolveStorefrontSeoFallbacks,
  resolveEntitySeoResolution,
  ENTITY_UNAVAILABLE_ROBOTS_META,
  ENTITY_DEFAULT_ROBOTS_META,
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
    postSlug: null,
  });
  assert.deepEqual(parseStorePath('/store/atelier-kuro/about'), {
    slug: 'atelier-kuro',
    pageSlug: 'about',
    postSlug: null,
  });
  assert.deepEqual(parseStorePath('/store', 'sonic-labs', 'faq'), {
    slug: 'sonic-labs',
    pageSlug: 'faq',
    postSlug: null,
  });
});

test('parseStorePath resolves the clean blog post URL /store/:slug/blog/:postSlug (migration 2026)', () => {
  assert.deepEqual(parseStorePath('/store/atelier-kuro/blog/studio-notes-fall-release'), {
    slug: 'atelier-kuro',
    pageSlug: 'blog',
    postSlug: 'studio-notes-fall-release',
  });
  // The blog LISTING keeps postSlug null so the feed renders.
  assert.deepEqual(parseStorePath('/store/atelier-kuro/blog'), {
    slug: 'atelier-kuro',
    pageSlug: 'blog',
    postSlug: null,
  });
  // Encoded slugs decode (a post slug with an escaped hyphen-word segment).
  assert.equal(parseStorePath('/store/atelier-kuro/blog/care%20guide').postSlug, 'care guide');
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

test('resolveStorefrontSeoFallbacks defaults to production values when env is absent', () => {
  const fb = resolveStorefrontSeoFallbacks({});
  assert.equal(fb.storePreviewSlug, DEFAULT_STORE_PREVIEW_SLUG);
  assert.equal(fb.ogImageStore, DEFAULT_OG_IMAGE_STORE);
  assert.equal(fb.ogImageProduct, DEFAULT_OG_IMAGE_PRODUCT);
});

test('resolveStorefrontSeoFallbacks honors env overrides for custom-domain deploys', () => {
  const fb = resolveStorefrontSeoFallbacks({
    STORE_PREVIEW_SLUG: 'My-Shop',
    OG_IMAGE_FALLBACK_STORE: 'https://cdn.customdomain.com/store-og.png',
    OG_IMAGE_FALLBACK_PRODUCT: 'https://cdn.customdomain.com/product-og.png',
  });
  assert.equal(fb.storePreviewSlug, 'my-shop');
  assert.equal(fb.ogImageStore, 'https://cdn.customdomain.com/store-og.png');
  assert.equal(fb.ogImageProduct, 'https://cdn.customdomain.com/product-og.png');
});

test('resolveStorefrontSeoFallbacks fails closed on invalid or dangerous values', () => {
  const fb = resolveStorefrontSeoFallbacks({
    STORE_PREVIEW_SLUG: '../etc/passwd',
    OG_IMAGE_FALLBACK_STORE: 'javascript:alert(1)',
    OG_IMAGE_FALLBACK_PRODUCT: '   ',
  });
  assert.equal(fb.storePreviewSlug, DEFAULT_STORE_PREVIEW_SLUG);
  assert.equal(fb.ogImageStore, DEFAULT_OG_IMAGE_STORE);
  assert.equal(fb.ogImageProduct, DEFAULT_OG_IMAGE_PRODUCT);
});

test('buildStoreSeoMetadata uses env-derived fallbacks without changing defaults', () => {
  const base = buildStoreSeoMetadata({ slug: '', pageSlug: 'home', siteOrigin: 'https://x.dev' });
  assert.equal(base.title.includes(DEFAULT_STORE_PREVIEW_SLUG), true);
  assert.equal(base.ogImage, DEFAULT_OG_IMAGE_STORE);
  const custom = buildStoreSeoMetadata({
    slug: '',
    pageSlug: 'home',
    siteOrigin: 'https://x.dev',
    fallbackSlug: 'demo-shop',
    fallbackOgImage: 'https://cdn.customdomain.com/og.png',
  });
  assert.equal(custom.title.includes('demo-shop'), true);
  assert.equal(custom.ogImage, 'https://cdn.customdomain.com/og.png');
});

test('buildProductSeoMetadata uses the env-derived OG fallback only when the product has no image', () => {
  const fallback = buildProductSeoMetadata({
    slug: 'lamp',
    siteOrigin: 'https://x.dev',
    fallbackOgImage: 'https://cdn.customdomain.com/product-og.png',
  });
  assert.equal(fallback.ogImage, 'https://cdn.customdomain.com/product-og.png');
  const withImage = buildProductSeoMetadata({
    slug: 'lamp',
    siteOrigin: 'https://x.dev',
    fallbackOgImage: 'https://cdn.customdomain.com/product-og.png',
    product: { title: 'Desk Lamp', images: ['https://cdn.example.com/lamp.jpg'] },
  });
  assert.equal(withImage.ogImage, 'https://cdn.example.com/lamp.jpg');
});

test('resolveSearchAssetCandidates prefers the extensionless export and falls back safely', () => {
  const candidates = resolveSearchAssetCandidates();
  assert.equal(candidates[0], '/search');
  assert.ok(candidates.includes('/search.html'));
  assert.ok(candidates.includes('/index.html'));
});

test('isFacetedSearchQuery: any param (even empty-valued) makes the URL faceted', () => {
  // Clean /search must stay indexable.
  assert.equal(isFacetedSearchQuery(new URLSearchParams('')), false);
  // Faceted variants — infinite URL space — must noindex.
  assert.equal(isFacetedSearchQuery(new URLSearchParams('q=headphones')), true);
  assert.equal(
    isFacetedSearchQuery(new URLSearchParams('categoryId=electronics-tech&minPriceCents=1000')),
    true
  );
  // Empty-valued param is still a variant (canonical /search covers it).
  assert.equal(isFacetedSearchQuery(new URLSearchParams('sort=')), true);
  assert.equal(isFacetedSearchQuery(new URLSearchParams('page=2')), true);
});

test('buildStoreSeoMetadata emits schema.org/Store JSON-LD with rating when count > 0', () => {
  const meta = buildStoreSeoMetadata({
    slug: 'atelier-kuro',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: {
      name: 'Atelier Kuro',
      tagline: 'Architectural apparel',
      ratingAvg: 5,
      ratingCount: 1,
    },
  });
  assert.ok(meta.jsonLd);
  const ld = JSON.parse(meta.jsonLd) as Record<string, unknown>;
  assert.equal(ld['@type'], 'Store');
  assert.equal(ld.name, 'Atelier Kuro');
  assert.equal(ld.url, 'https://easyshopai.pages.dev/store/atelier-kuro');
  const rating = ld.aggregateRating as Record<string, unknown>;
  assert.equal(rating.ratingValue, '5.0');
  assert.equal(rating.reviewCount, 1);
});

test('buildStoreSeoMetadata omits AggregateRating at zero reviews and clamps > 5', () => {
  const zero = buildStoreSeoMetadata({
    slug: 's',
    siteOrigin: 'https://x.dev',
    store: { ratingAvg: 4.2, ratingCount: 0 },
  });
  const zeroLd = JSON.parse(zero.jsonLd!) as Record<string, unknown>;
  assert.equal('aggregateRating' in zeroLd, false);
  const clamped = buildStoreSeoMetadata({
    slug: 's',
    siteOrigin: 'https://x.dev',
    store: { ratingAvg: 9.7, ratingCount: 3 },
  });
  const clampedLd = JSON.parse(clamped.jsonLd!) as Record<string, unknown>;
  assert.equal((clampedLd.aggregateRating as Record<string, unknown>).ratingValue, '5.0');
});

test('buildStoreSeoMetadata JSON-LD escapes angle brackets from store-supplied strings', () => {
  const meta = buildStoreSeoMetadata({
    slug: 's',
    siteOrigin: 'https://x.dev',
    store: { tagline: '</script><script>alert(1)</script>' },
  });
  assert.ok(meta.jsonLd!.includes('\\u003c/script'));
  // The escaped block must not contain a raw `</script>` sequence.
  assert.ok(!meta.jsonLd!.includes('</script>'));
});

test('buildStoreSeoMetadata subpage JSON-LD url points at the subpage', () => {
  const meta = buildStoreSeoMetadata({
    slug: 'atelier-kuro',
    pageSlug: 'about',
    siteOrigin: 'https://x.dev',
    store: { name: 'Atelier Kuro' },
  });
  const ld = JSON.parse(meta.jsonLd!) as Record<string, unknown>;
  assert.equal(ld.url, 'https://x.dev/store/atelier-kuro/about');
});

test('resolveStaticAssetCandidates chains extensionless, dir index, .html, shell', () => {
  const c = resolveStaticAssetCandidates('cart');
  assert.deepEqual(c, ['/cart', '/cart/index.html', '/cart.html', '/index.html']);
  assert.deepEqual(resolveSearchAssetCandidates(), resolveStaticAssetCandidates('search'));
});

// ---- buildStoresDirectoryJsonLd (functions/stores.ts server-side ItemList) ----

test('buildStoresDirectoryJsonLd mirrors the client builder conventions exactly', () => {
  const json = buildStoresDirectoryJsonLd({
    stores: [
      { slug: 'atelier-kuro', name: 'Atelier Kuro', tagline: 'Quiet luxury knitwear', ratingAvg: 4.83, ratingCount: 12 },
      { slug: 'zero-ratings', name: 'Zero Ratings', description: 'No reviews yet', ratingAvg: 0, ratingCount: 0 },
    ],
    total: 57,
    origin: 'https://easyshopai.pages.dev/',
  });
  assert.ok(json);
  const ld = JSON.parse(json) as Record<string, never> & {
    '@type': string;
    numberOfItems: number;
    itemListElement: Array<{ position: number; item: Record<string, unknown> }>;
  };
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld.numberOfItems, 57);
  assert.equal(ld.itemListElement.length, 2);
  const first = ld.itemListElement[0]!.item;
  assert.equal(first['@type'], 'Store');
  assert.equal(first.name, 'Atelier Kuro');
  assert.equal(first.url, 'https://easyshopai.pages.dev/store/atelier-kuro');
  assert.equal(first.description, 'Quiet luxury knitwear');
  // clamp-to-5, 1 decimal, only when ratingCount > 0 AND ratingAvg > 0
  assert.deepEqual(first.aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: 12 });
  const second = ld.itemListElement[1]!.item;
  assert.equal(second.aggregateRating, undefined);
  assert.ok(ld.itemListElement[0]!.position === 1 && ld.itemListElement[1]!.position === 2);
});


test('buildStoresDirectoryJsonLd clamps ratings above 5 to exactly 5', () => {
  const json = buildStoresDirectoryJsonLd({
    stores: [{ slug: 'x', name: 'X', ratingAvg: 9.9, ratingCount: 3 }],
    origin: 'https://x.test',
  });
  const ld = JSON.parse(json!) as { itemListElement: Array<{ item: Record<string, unknown> }> };
  assert.deepEqual(ld.itemListElement[0]!.item.aggregateRating, {
    '@type': 'AggregateRating',
    ratingValue: 5,
    reviewCount: 3,
  });
});

test('buildStoresDirectoryJsonLd escapes angles so store strings cannot break out of the script tag', () => {
  const json = buildStoresDirectoryJsonLd({
    stores: [{ slug: 'evil', name: '</script><script>alert(1)</script>', tagline: 'x' }],
    origin: 'https://x.test',
  });
  assert.ok(json);
  assert.ok(!json.includes('</script>'), 'raw </script> must never appear in the serialized block');
});

test('buildStoresDirectoryJsonLd returns null for empty / unusable lists (fail open)', () => {
  assert.equal(buildStoresDirectoryJsonLd({ stores: [], origin: 'https://x.test' }), null);
  assert.equal(
    buildStoresDirectoryJsonLd({ stores: [{ name: '', slug: '' }], origin: 'https://x.test' }),
    null
  );
});

// --- buildRouteSeoMetadata (2026-12-08 cycle 8: per-route og/twitter serving layer) ---

test('buildRouteSeoMetadata emits the static page title+description for every public route', () => {
  for (const route of ['search', 'stores', 'compare', 'app'] as const) {
    const meta = buildRouteSeoMetadata({ route, siteOrigin: 'https://easyshopai.pages.dev' });
    assert.equal(meta.ogType, 'website');
    // search/stores/compare use the team " — EasyShop AI" suffix convention;
    // app's real title IS "Get the app — EasyShop AI for Android" (ends with
    // its product qualifier), so assert brand presence rather than suffix.
    assert.ok(meta.title.includes('EasyShop AI'), `${route} og:title carries the brand`);
    if (route !== 'app') {
      assert.ok(meta.title.endsWith('— EasyShop AI'), `${route} og:title uses the team suffix`);
    }
    assert.ok(meta.description.length > 40, `${route} og:description is the real page copy`);
    assert.ok(!meta.description.includes('Discover products and independent stores'),
      `${route} must NOT ship the homepage's generic description`);
  }
  assert.equal(buildRouteSeoMetadata({ route: 'search', siteOrigin: 'https://x.test' }).title,
    'Search products & stores — EasyShop AI');
  assert.equal(buildRouteSeoMetadata({ route: 'stores', siteOrigin: 'https://x.test' }).title,
    'Stores directory — EasyShop AI');
  assert.equal(buildRouteSeoMetadata({ route: 'compare', siteOrigin: 'https://x.test' }).title,
    'Compare products side by side — EasyShop AI');
  assert.equal(buildRouteSeoMetadata({ route: 'app', siteOrigin: 'https://x.test' }).title,
    'Get the app — EasyShop AI for Android');
});

test('buildRouteSeoMetadata builds absolute og:url and og:image from the site origin', () => {
  const meta = buildRouteSeoMetadata({ route: 'stores', siteOrigin: 'https://easyshopai.pages.dev/' });
  assert.equal(meta.ogUrl, 'https://easyshopai.pages.dev/stores');
  assert.equal(meta.ogImage, 'https://easyshopai.pages.dev/images/marketplace-hero.jpg');
  const app = buildRouteSeoMetadata({ route: 'app', siteOrigin: 'https://preview.example.pages.dev' });
  assert.equal(app.ogUrl, 'https://preview.example.pages.dev/app');
  assert.equal(app.ogImage, 'https://preview.example.pages.dev/images/marketplace-hero.jpg');
});

test('buildRouteSeoMetadata throws on an unknown route (fail loud, not homepage bleed)', () => {
  assert.throws(() =>
    buildRouteSeoMetadata({ route: 'nope' as 'search', siteOrigin: 'https://x.test' })
  );
});

test('escapeHtmlAttr neutralizes &, quotes and angles in meta content values', async () => {
  const { escapeHtmlAttr } = await import('./serving-seo');
  assert.equal(escapeHtmlAttr('Search products & stores'), 'Search products &amp; stores');
  assert.equal(escapeHtmlAttr('a"b<c>d'), 'a&quot;b&lt;c&gt;d');
});

test('resolveEntitySeoResolution: 404 = unavailable, 2xx = resolved, null and other statuses = fail_open', () => {
  assert.equal(resolveEntitySeoResolution(200), 'resolved');
  assert.equal(resolveEntitySeoResolution(204), 'resolved');
  assert.equal(resolveEntitySeoResolution(404), 'unavailable');
  assert.equal(resolveEntitySeoResolution(null), 'fail_open'); // network failure — never deindex
  assert.equal(resolveEntitySeoResolution(401), 'fail_open');
  assert.equal(resolveEntitySeoResolution(403), 'fail_open');
  assert.equal(resolveEntitySeoResolution(429), 'fail_open');
  assert.equal(resolveEntitySeoResolution(500), 'fail_open');
});

test('entity robots meta constants carry the exact directives the functions append', () => {
  assert.equal(ENTITY_UNAVAILABLE_ROBOTS_META, '<meta name="robots" content="noindex, follow" />');
  assert.equal(ENTITY_DEFAULT_ROBOTS_META, '<meta name="robots" content="index, follow" />');
});

// ---------------------------------------------------------------------------
// canonicalizeSearchQueryParams — Gate 0 F4 regression tests (legacy ?query=
// alias on /search must 308 onto the canonical ?q= form, never render the
// unfiltered catalog).
// ---------------------------------------------------------------------------

test('canonicalizeSearchQueryParams: no query param = pass-through (null)', () => {
  assert.equal(canonicalizeSearchQueryParams(new URLSearchParams('')), null);
  assert.equal(canonicalizeSearchQueryParams(new URLSearchParams('q=headphones')), null);
  assert.equal(
    canonicalizeSearchQueryParams(new URLSearchParams('q=headphones&sort=new&page=2')),
    null
  );
});

test('canonicalizeSearchQueryParams: bare ?query= maps to q=, dropping the alias', () => {
  assert.equal(canonicalizeSearchQueryParams(new URLSearchParams('query=headphones')), 'q=headphones');
});

test('canonicalizeSearchQueryParams: preserves unrelated facets in order', () => {
  assert.equal(
    canonicalizeSearchQueryParams(
      new URLSearchParams('query=headphones&sort=new&page=2&minPriceCents=2500')
    ),
    'sort=new&page=2&minPriceCents=2500&q=headphones'
  );
});

test('canonicalizeSearchQueryParams: q wins when both q and query exist', () => {
  assert.equal(
    canonicalizeSearchQueryParams(new URLSearchParams('q=shoes&query=headphones')),
    'q=shoes'
  );
});

test('canonicalizeSearchQueryParams: empty query= is cleaned (drops the junk param, no q added)', () => {
  assert.equal(canonicalizeSearchQueryParams(new URLSearchParams('query=')), '');
});

test('canonicalizeSearchQueryParams: repeated query= params all dropped, first value used', () => {
  assert.equal(
    canonicalizeSearchQueryParams(new URLSearchParams('query=a&query=b&sort=new')),
    'sort=new&q=a'
  );
});

test('canonicalizeSearchQueryParams: encodes unsafe characters in q (XSS/protocol-safe Location)', () => {
  const merged = canonicalizeSearchQueryParams(new URLSearchParams('query=wireless "buds" <x>'));
  assert.ok(merged !== null);
  const roundTrip = new URLSearchParams(merged);
  assert.equal(roundTrip.get('q'), 'wireless "buds" <x>');
  assert.ok(!merged.includes('<x>') && !merged.includes('"buds"'));
});

test('buildStorePostSeoMetadata builds article share meta + BlogPosting JSON-LD (migration 2026)', () => {
  const meta = buildStorePostSeoMetadata({
    slug: 'atelier-kuro',
    postSlug: 'studio-notes',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: { name: 'Atelier Kuro', tagline: 'Quiet essentials', ogImageUrl: 'https://img.example/store.jpg' },
    post: {
      title: 'Studio Notes',
      excerpt: 'How the release came together',
      coverUrl: 'https://img.example/cover.jpg',
      publishedAt: '2026-12-10T09:00:00+00:00',
      updatedAt: '2026-12-11T09:00:00+00:00',
    },
  });
  assert.equal(meta.title, 'Studio Notes — Atelier Kuro | EasyShop AI');
  assert.equal(meta.description, 'How the release came together');
  assert.equal(meta.ogImage, 'https://img.example/cover.jpg', 'post cover wins over store OG image');
  assert.equal(meta.ogUrl, 'https://easyshopai.pages.dev/store/atelier-kuro/blog/studio-notes');
  assert.equal(meta.ogType, 'article');
  const ld = JSON.parse(meta.jsonLd) as Record<string, unknown>;
  assert.equal(ld['@type'], 'BlogPosting');
  assert.equal(ld.headline, 'Studio Notes');
  assert.equal(ld.datePublished, '2026-12-10T09:00:00.000Z');
  assert.equal(ld.dateModified, '2026-12-11T09:00:00.000Z');
  const author = ld.author as { '@type': string; name: string };
  assert.equal(author.name, 'Atelier Kuro');
});

test('buildStorePostSeoMetadata falls back to store meta and omits invalid dates (never invents)', () => {
  const meta = buildStorePostSeoMetadata({
    slug: 'atelier-kuro',
    postSlug: 'untitled',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: { name: 'Atelier Kuro', tagline: 'Quiet essentials' },
    post: { title: null, excerpt: null, publishedAt: 'not-a-date', updatedAt: null },
  });
  assert.equal(meta.description, 'Quiet essentials', 'excerpt falls back to the store tagline');
  assert.equal(meta.ogImage, DEFAULT_OG_IMAGE_STORE, 'missing covers fall back to the store OG default');
  const ld = JSON.parse(meta.jsonLd) as Record<string, unknown>;
  assert.equal(ld.datePublished, undefined, 'an unparseable date is omitted, never fabricated');
  assert.equal(ld.dateModified, undefined);
  assert.equal(ld.headline, 'Post by Atelier Kuro');
});

test('buildStorePostSeoMetadata escapes angle brackets so no </script> can break out', () => {
  const meta = buildStorePostSeoMetadata({
    slug: 'atelier-kuro',
    postSlug: 'xss-attempt',
    siteOrigin: 'https://easyshopai.pages.dev',
    store: { name: 'Atelier Kuro' },
    post: { title: '</script><script>alert(1)</script>', excerpt: 'x' },
  });
  assert.ok(!meta.jsonLd.includes('</script>'), 'closing script tags must be escaped in the JSON-LD payload');
  assert.ok(meta.jsonLd.includes('\\u003c'));
});

test('canonicalProductRoutePath maps plural API-style product URLs onto the canonical singular route (QA-05)', () => {
  assert.equal(canonicalProductRoutePath('/products'), '/product');
  assert.equal(
    canonicalProductRoutePath('/products/anc-studio-wireless-headphones'),
    '/product/anc-studio-wireless-headphones',
  );
  assert.equal(
    canonicalProductRoutePath('/products/agency-commerce-design-system/'),
    '/product/agency-commerce-design-system/',
  );
  assert.equal(canonicalProductRoutePath('/products/a/b'), '/product/a/b');
  // The helper's contract is pathname-only: callers pass url.pathname, which can never
  // carry a query string (the Function preserves search separately).
  assert.equal(canonicalProductRoutePath('/products?x=1'), null, 'query chars are not a segment boundary — pathname-only contract');
  assert.equal(canonicalProductRoutePath('/productsfoo'), null, 'prefix without segment boundary must not match');
  assert.equal(canonicalProductRoutePath('/product/foo'), null, 'canonical singular route is not rewritten');
  assert.equal(canonicalProductRoutePath('/'), null);
  assert.equal(canonicalProductRoutePath('/stores'), null);
});
