import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from '@easyshop/shared';
import {
  analyzeCartFulfillment,
  getVisibleSectionsForPage,
  mapPlatformActionToMobileTarget,
  notificationLinkHostAllowlist,
  parseNotificationLink,
  removeSavedAddressByIndex,
  setDefaultSavedAddressByIndex,
  validatePasswordChange,
} from './navigation-helper.js';

test('mapPlatformActionToMobileTarget maps navigation actions deterministically', () => {
  const pdp = mapPlatformActionToMobileTarget({
    type: 'navigate_to_product',
    productId: 'prod-1',
    slug: 'kuro-wool-coat',
    storeSlug: 'atelier-kuro',
  });
  assert.deepEqual(pdp, {
    screen: 'ProductDetail',
    params: { idOrSlug: 'kuro-wool-coat', storeSlug: 'atelier-kuro' },
  });

  const search = mapPlatformActionToMobileTarget({
    type: 'navigate_to_search',
    query: 'red t-shirt',
    maxPriceCents: 5000,
    sort: 'best_selling',
  });
  assert.equal(search.screen, 'Search');
  if (search.screen === 'Search') {
    assert.equal(search.params.q, 'red t-shirt');
    assert.equal(search.params.maxPriceCents, 5000);
    assert.equal(search.params.sort, 'best_selling');
  }

  const store = mapPlatformActionToMobileTarget({
    type: 'navigate_to_store',
    storeId: 's1',
    storeSlug: 'soniclabs-audio',
  });
  assert.deepEqual(store, {
    screen: 'Storefront',
    params: { slug: 'soniclabs-audio', storeId: 's1' },
  });
});

test('getVisibleSectionsForPage filters hidden sections and resolves fallback page', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Kuro', tagline: 'Modern minimalism' });
  const homePage = ast.pages[0];
  assert.ok(homePage);
  const firstSection = homePage.sections[0];
  assert.ok(firstSection);
  firstSection.visible = false;
  const visibleHome = getVisibleSectionsForPage(ast, 'home');
  assert.equal(visibleHome.length, homePage.sections.length - 1);
  assert.equal(visibleHome[0]?.type, 'hero');
  const faq = getVisibleSectionsForPage(ast, 'faq');
  assert.equal(faq[0]?.type, 'faq_accordion');
});

test('analyzeCartFulfillment distinguishes physical, digital, and service slot requirements', () => {
  const digitalOnly = analyzeCartFulfillment([
    {
      id: 'c1',
      storeId: 's1',
      productId: 'p1',
      variantId: null,
      fulfillmentType: 'digital',
      quantity: 1,
      unitPriceCents: 2900,
      lineTotalCents: 2900,
      serviceSlot: null,
      product: {
        id: 'p1',
        slug: 'ui-kit',
        title: 'UI Kit',
        images: [],
        stockQty: 100,
        trackInventory: false,
      },
      variant: null,
    },
  ]);
  assert.equal(digitalOnly.requiresShippingAddress, false);
  assert.equal(digitalOnly.hasDigitalItems, true);
  assert.equal(digitalOnly.missingServiceSlotCount, 0);

  const mixed = analyzeCartFulfillment([
    {
      id: 'c2',
      storeId: 's1',
      productId: 'p2',
      variantId: null,
      fulfillmentType: 'service',
      quantity: 1,
      unitPriceCents: 7500,
      lineTotalCents: 7500,
      serviceSlot: null,
      product: {
        id: 'p2',
        slug: 'audio-calibration-session',
        title: 'Audio Calibration Session',
        images: [],
        stockQty: 10,
        trackInventory: true,
      },
      variant: null,
    },
  ]);
  assert.equal(mixed.hasServiceItems, true);
  assert.equal(mixed.missingServiceSlotCount, 1);
});

test('parseNotificationLink routes internal and EasyShop URLs while rejecting external/unsafe links', () => {
  assert.deepEqual(parseNotificationLink('/orders/ord-123'), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-123' },
  });
  assert.deepEqual(parseNotificationLink('https://easyshopai.pages.dev/store/atelier-kuro'), {
    tab: 'StoresTab',
    screen: 'Storefront',
    params: { slug: 'atelier-kuro' },
  });
  assert.deepEqual(parseNotificationLink('/seller?tab=chats&storeId=st-1'), {
    tab: 'AccountTab',
    screen: 'SellerDashboard',
    params: { initialStoreId: 'st-1' },
  });
  assert.deepEqual(parseNotificationLink('/product/wool-coat'), {
    tab: 'MarketplaceTab',
    screen: 'ProductDetail',
    params: { idOrSlug: 'wool-coat' },
  });
  assert.equal(parseNotificationLink('https://evil.example/store/foo'), null);
  assert.equal(parseNotificationLink('javascript:alert(1)'), null);
  assert.equal(parseNotificationLink(null), null);
});

test('notificationLinkHostAllowlist defaults to the production web origin', () => {
  assert.deepEqual(notificationLinkHostAllowlist({}), ['easyshopai.pages.dev']);
  assert.deepEqual(notificationLinkHostAllowlist({ EXPO_PUBLIC_APP_URL: 'https://easyshopai.pages.dev/' }), [
    'easyshopai.pages.dev',
  ]);
});

test('notification deep links follow EXPO_PUBLIC_APP_URL for custom domains and still reject strangers', () => {
  const env = { EXPO_PUBLIC_APP_URL: 'https://shop.acme.com' };
  assert.deepEqual(notificationLinkHostAllowlist(env), ['shop.acme.com']);
  assert.deepEqual(
    parseNotificationLink('https://shop.acme.com/orders/ord-9', env),
    { tab: 'AccountTab', screen: 'OrderDetail', params: { orderId: 'ord-9' } }
  );
  assert.equal(parseNotificationLink('https://easyshopai.pages.dev/store/foo', env), null);
  assert.equal(parseNotificationLink('https://evil.example/store/foo', env), null);
  assert.equal(parseNotificationLink('javascript:alert(1)', env), null);
  assert.deepEqual(
    parseNotificationLink('/product/wool-coat', env),
    { tab: 'MarketplaceTab', screen: 'ProductDetail', params: { idOrSlug: 'wool-coat' } }
  );
});

test('saved address helpers reassign default cleanly on remove or set-default', () => {
  const initial = [
    { label: 'Home', isDefault: true },
    { label: 'Work', isDefault: false },
  ];
  const afterRemove = removeSavedAddressByIndex(initial, 0);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0]?.label, 'Work');
  assert.equal(afterRemove[0]?.isDefault, true);

  const afterSetDefault = setDefaultSavedAddressByIndex(initial, 1);
  assert.equal(afterSetDefault[0]?.isDefault, false);
  assert.equal(afterSetDefault[1]?.isDefault, true);
});

test('validatePasswordChange checks length and confirmation match', () => {
  assert.ok(validatePasswordChange('short', 'short'));
  assert.ok(validatePasswordChange('validpass1', 'validpass2'));
  assert.equal(validatePasswordChange('validpass1', 'validpass1'), null);
});

// --- Hostile-input battery (baseline follow-up: the deep-link + AI-action
// boundary is a public attack surface — push payloads and crafted links at
// both parsers and pin the safe behavior. ---

test('parseNotificationLink rejects the userinfo trick and hostname look-alikes', () => {
  // userinfo makes the HOST evil.example; the allowlist must see through it.
  assert.equal(parseNotificationLink('https://easyshopai.pages.dev@evil.example/store/foo'), null);
  // Authority is the host after the last @: our host with creds — hostname
  // check passes; only pathname+search are ever consumed (no fetch), and the
  // path does not match a route → null.
  assert.equal(parseNotificationLink('https://user:pass@easyshopai.pages.dev/not-a-route'), null);
  assert.deepEqual(parseNotificationLink('https://user@easyshopai.pages.dev/orders/ord-1'), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-1' },
  });
});

test('parseNotificationLink handles backslash confusion safely (WHATWG treats \\ as /)', () => {
  // 'https://good\@evil/...' parses with our host as authority and a path the
  // route regexes never match → null (never an external hop).
  assert.equal(parseNotificationLink('https://easyshopai.pages.dev\\@evil.example/store/foo'), null);
});

test('parseNotificationLink: port-on-our-host still routes in-app only', () => {
  // Hostname allowlist passes (same host, any port); the parser consumes
  // only pathname+search and routes in-app — no fetch, no external hop.
  assert.deepEqual(parseNotificationLink('https://easyshopai.pages.dev:8443/orders/ord-1'), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-1' },
  });
});

test('parseNotificationLink: easyshop:// payloads route in-app or drop, never fetch', () => {
  assert.deepEqual(parseNotificationLink('easyshop://evil.example/store/foo'), {
    tab: 'StoresTab',
    screen: 'Storefront',
    params: { slug: 'foo' },
  });
  assert.equal(parseNotificationLink('easyshop://not-a-route'), null);
  assert.equal(parseNotificationLink('easyshop:///'), null);
});

test('parseNotificationLink: path traversal and control chars never escape the route capture', () => {
  // '../..' contains slashes → the [^/]+ captures never match → null.
  assert.equal(parseNotificationLink('/orders/../../admin'), null);
  assert.equal(parseNotificationLink('/store/../orders/ord-1'), null);
});

test('parseNotificationLink tolerates non-string garbage input', () => {
  assert.equal(parseNotificationLink(123 as unknown as string), null);
  assert.equal(parseNotificationLink({} as unknown as string), null);
  assert.equal(parseNotificationLink('   '), null);
  assert.equal(parseNotificationLink('https://'), null);
});

test('mapPlatformActionToMobileTarget clamps hostile add_to_cart quantities', () => {
  // Hostile payloads deliberately violate the shared Zod contract (cached,
  // hand-edited or malformed data) — hence the casts. The consuming boundary
  // must stay safe regardless.
  const base = { productId: 'p1', variantId: 'v1' };
  const hostile = (quantity: unknown) =>
    mapPlatformActionToMobileTarget({
      type: 'add_to_cart',
      ...base,
      quantity,
    } as unknown as Parameters<typeof mapPlatformActionToMobileTarget>[0]);
  // Zero/negative/fractional/absurd quantities normalize to a safe positive
  // integer (default 1, ceiling 20), never a negative or 5000-item line.
  assert.deepEqual(hostile(0), { screen: 'ConfirmAddToCart', params: { productId: 'p1', variantId: 'v1', quantity: 1 } });
  assert.deepEqual(hostile(-3), { screen: 'ConfirmAddToCart', params: { productId: 'p1', variantId: 'v1', quantity: 1 } });
  assert.deepEqual(hostile(2.9), { screen: 'ConfirmAddToCart', params: { productId: 'p1', variantId: 'v1', quantity: 2 } });
  assert.deepEqual(hostile(5000), { screen: 'ConfirmAddToCart', params: { productId: 'p1', variantId: 'v1', quantity: 20 } });
  assert.deepEqual(hostile(NaN), { screen: 'ConfirmAddToCart', params: { productId: 'p1', variantId: 'v1', quantity: 1 } });
});

test('mapPlatformActionToMobileTarget caps hostile compare lists and drops non-string ids', () => {
  const many = Array.from({ length: 50 }, (_, i) => `p${i}`);
  const capped = mapPlatformActionToMobileTarget({
    type: 'open_compare',
    productIds: many,
  }) as { screen: 'Compare'; params: { productIds: string[] } };
  assert.equal(capped.params.productIds.length, 4);
  assert.deepEqual(capped.params.productIds, ['p0', 'p1', 'p2', 'p3']);

  const junk = mapPlatformActionToMobileTarget({
    type: 'open_compare',
    productIds: ['p1', '', 42, null, 'p2'] as unknown as string[],
  }) as { screen: 'Compare'; params: { productIds: string[] } };
  assert.deepEqual(junk.params.productIds, ['p1', 'p2']);

  const empty = mapPlatformActionToMobileTarget({
    type: 'open_compare',
    productIds: [],
  }) as { screen: 'Compare'; params: { productIds: string[] } };
  assert.deepEqual(empty.params.productIds, []);
});

test('mapPlatformActionToMobileTarget sanitizes hostile search price bounds (M-01 class)', () => {
  const zeroed = mapPlatformActionToMobileTarget({
    type: 'navigate_to_search',
    query: 'wireless headphones',
    maxPriceCents: 0,
    minPriceCents: -100,
  }) as { screen: 'Search'; params: { maxPriceCents?: number; minPriceCents?: number } };
  assert.equal(zeroed.params.maxPriceCents, undefined);
  assert.equal(zeroed.params.minPriceCents, undefined);
});
