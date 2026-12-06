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
