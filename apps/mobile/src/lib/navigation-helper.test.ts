import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from '@easyshop/shared';
import {
  analyzeCartFulfillment,
  getVisibleSectionsForPage,
  mapPlatformActionToMobileTarget,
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
