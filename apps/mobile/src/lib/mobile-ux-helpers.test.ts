import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst, type ProductDTO } from '@easyshop/shared';
import {
  canQuickAddProduct,
  computePercentOff,
  findCollectionPreviewProduct,
  parseMobileNotificationRoute,
  removeSavedAddress,
  resolveStorefrontSecondaryTarget,
  setDefaultSavedAddress,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from './mobile-ux-helpers';

function makeProduct(overrides: Partial<ProductDTO> = {}): ProductDTO {
  return {
    id: 'p1',
    storeId: 's1',
    slug: 'prod-1',
    title: 'Ceramic Mug',
    subtitle: 'Wheel-thrown',
    description: '',
    brand: 'Kuro',
    fulfillmentType: 'physical',
    categoryId: 'home',
    subcategoryId: 'mugs',
    priceCents: 2400,
    compareAtPriceCents: 3200,
    stockQty: 5,
    trackInventory: true,
    serviceSlots: [],
    wholesaleTiers: [],
    images: [],
    specs: {},
    tags: ['ceramic'],
    status: 'active',
    isFeatured: true,
    ratingAvg: 4.8,
    ratingCount: 12,
    salesCount: 30,
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('resolveStorefrontSecondaryTarget prefers existing pages and never invents a missing slug', () => {
  const ast = createDefaultAst({ storeName: 'Test Store', tagline: 'Craft' });
  const target = resolveStorefrontSecondaryTarget(ast, [makeProduct()]);
  assert.equal(target.type, 'page');
  if (target.type === 'page') {
    assert.ok(ast.pages.some((p) => p.slug === target.slug));
  }

  const singlePageAst = {
    ...ast,
    pages: [ast.pages[0]!],
  };
  const fallback = resolveStorefrontSecondaryTarget(singlePageAst, [makeProduct({ id: 'p1' }), makeProduct({ id: 'p2' })]);
  assert.equal(fallback.type, 'product');
  if (fallback.type === 'product') {
    assert.equal(fallback.product.id, 'p2');
  }
});

test('findCollectionPreviewProduct matches by title/tags and falls back cleanly', () => {
  const p1 = makeProduct({ id: 'p1', title: 'Desk Lamp', tags: ['lighting'] });
  const p2 = makeProduct({ id: 'p2', title: 'Matcha Bowl', tags: ['tea'] });
  assert.equal(findCollectionPreviewProduct('col1', 'Tea', [p1, p2])?.id, 'p2');
  assert.equal(findCollectionPreviewProduct('col2', 'Jewelry', [p1, p2])?.id, 'p1');
  assert.equal(findCollectionPreviewProduct('col3', 'Anything', []), null);
});

test('computePercentOff & canQuickAddProduct validate discounts and stock/variants', () => {
  assert.equal(computePercentOff(2400, 3200), 25);
  assert.equal(computePercentOff(2400, 2400), null);
  assert.equal(computePercentOff(2400, null), null);

  assert.deepEqual(canQuickAddProduct(makeProduct()), { allowed: true, reason: 'ok' });
  assert.deepEqual(canQuickAddProduct(makeProduct({ stockQty: 0, trackInventory: true })), {
    allowed: false,
    reason: 'out_of_stock',
  });
  assert.deepEqual(canQuickAddProduct(makeProduct({ fulfillmentType: 'service' })), {
    allowed: false,
    reason: 'choose_options',
  });
  assert.deepEqual(
    canQuickAddProduct(makeProduct({ variants: [{ id: 'v1', productId: 'p1', sku: 'S1', title: 'M', priceCents: 2400, stockQty: 2, options: { size: 'M' }, imageUrl: null, isDefault: true }] })),
    { allowed: false, reason: 'choose_options' },
  );
  assert.deepEqual(canQuickAddProduct(makeProduct({ status: 'draft' })), {
    allowed: false,
    reason: 'unavailable',
  });
});

test('address helpers keep default invariant intact', () => {
  const list = [
    { id: '1', label: 'Home', isDefault: true },
    { id: '2', label: 'Work', isDefault: false },
  ];
  const removedDefault = removeSavedAddress(list, 0);
  assert.equal(removedDefault.length, 1);
  assert.equal(removedDefault[0]?.id, '2');
  assert.equal(removedDefault[0]?.isDefault, true);

  const switched = setDefaultSavedAddress(list, 1);
  assert.equal(switched[0]?.isDefault, false);
  assert.equal(switched[1]?.isDefault, true);
});

test('parseMobileNotificationRoute routes internal links safely and rejects external URLs', () => {
  assert.deepEqual(parseMobileNotificationRoute('/orders/ord-123'), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-123' },
  });
  assert.deepEqual(parseMobileNotificationRoute('/orders?id=ord-456'), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-456' },
  });
  assert.deepEqual(parseMobileNotificationRoute('/seller'), {
    tab: 'AccountTab',
    screen: 'SellerDashboard',
  });
  assert.deepEqual(
    parseMobileNotificationRoute('/seller?tab=chats&storeId=st-1&conversationId=conv-2'),
    {
      tab: 'AccountTab',
      screen: 'SellerDashboard',
      params: {
        initialStoreId: 'st-1',
        initialTab: 'chats',
        initialConversationId: 'conv-2',
      },
    }
  );
  assert.deepEqual(parseMobileNotificationRoute('/store/atelier-kuro'), {
    tab: 'StoresTab',
    screen: 'Storefront',
    params: { slug: 'atelier-kuro' },
  });
  assert.deepEqual(parseMobileNotificationRoute('/product/ceramic-mug'), {
    tab: 'MarketplaceTab',
    screen: 'ProductDetail',
    params: { idOrSlug: 'ceramic-mug' },
  });
  assert.equal(parseMobileNotificationRoute('https://evil.example/phish'), null);
});

test('profile and password validation rules catch invalid inputs', () => {
  assert.deepEqual(validateProfileUpdateInput('  Alex Doe  ', ' +1 555 0100 '), {
    ok: true,
    fullName: 'Alex Doe',
    phone: '+1 555 0100',
  });
  assert.equal(validateProfileUpdateInput('A', '').ok, false);
  assert.equal(validatePasswordChangeInput('short', 'short')?.includes('8'), true);
  assert.equal(validatePasswordChangeInput('validpass123', 'mismatch')?.includes('match'), true);
  assert.equal(validatePasswordChangeInput('validpass123', 'validpass123'), null);
});
