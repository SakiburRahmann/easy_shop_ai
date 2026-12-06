import test from 'node:test';
import assert from 'node:assert/strict';
import type { CartStoreBreakdownDTO, ProductDTO } from '@easyshop/shared';
import {
  hasSelectableVariants,
  isDirectUpsellAddEligible,
  isUpsellProductAvailable,
  pickStoreCartUpsells,
  selectUpsellSeedsByStore,
} from './cart-upsells';

function makeProduct(overrides: Partial<ProductDTO> = {}): ProductDTO {
  return {
    id: overrides.id ?? 'p-1',
    storeId: overrides.storeId ?? 's-1',
    slug: overrides.slug ?? 'item-1',
    title: overrides.title ?? 'Desk Lamp',
    subtitle: '',
    description: '',
    brand: 'Nordic Hearth',
    categoryId: 'home-living',
    subcategoryId: 'lighting',
    fulfillmentType: 'physical',
    priceCents: 4500,
    compareAtPriceCents: null,
    trackInventory: true,
    stockQty: 8,
    images: [],
    tags: [],
    isFeatured: false,
    status: 'active',
    ratingAvg: 4.8,
    ratingCount: 12,
    salesCount: 40,
    specs: {},
    wholesaleTiers: [],
    serviceSlots: [],
    createdAt: '2026-12-06T00:00:00Z',
    ...overrides,
  };
}

test('selectUpsellSeedsByStore extracts one seed slug/id per populated store group', () => {
  const groups = [
    {
      store: { id: 's-1', slug: 'nordic', name: 'Nordic', currency: 'USD' },
      items: [
        {
          id: 'ci-1',
          productId: 'p-1',
          quantity: 1,
          fulfillmentType: 'physical',
          unitPriceCents: 4500,
          lineTotalCents: 4500,
          serviceSlot: null,
          product: { id: 'p-1', slug: 'desk-lamp', title: 'Desk Lamp', images: [], stockQty: 5, trackInventory: true },
        },
      ],
      subtotalCents: 4500,
      shippingCents: 0,
      taxCents: 0,
    },
    {
      store: { id: 's-empty', slug: 'empty', name: 'Empty', currency: 'USD' },
      items: [],
      subtotalCents: 0,
      shippingCents: 0,
      taxCents: 0,
    },
  ] as unknown as CartStoreBreakdownDTO[];

  assert.deepEqual(selectUpsellSeedsByStore(groups), [
    { storeId: 's-1', storeName: 'Nordic', seedSlugOrId: 'desk-lamp' },
  ]);
});

test('pickStoreCartUpsells excludes cart items and out-of-stock tracked items and prioritizes same store', () => {
  const inCart = new Set(['p-in-cart']);
  const candidates = [
    makeProduct({ id: 'p-in-cart', storeId: 's-1', title: 'Already In Cart' }),
    makeProduct({ id: 'p-oos', storeId: 's-1', stockQty: 0, trackInventory: true, title: 'Out Of Stock' }),
    makeProduct({ id: 'p-other', storeId: 's-2', title: 'Other Store Item' }),
    makeProduct({ id: 'p-same-1', storeId: 's-1', title: 'Same Store Digital', fulfillmentType: 'digital', trackInventory: true, stockQty: 0 }),
    makeProduct({ id: 'p-same-2', storeId: 's-1', title: 'Same Store Ceramic Tray', stockQty: 4 }),
  ];

  const res = pickStoreCartUpsells({ storeId: 's-1', cartProductIds: inCart, candidates, limit: 3 });
  assert.equal(res.sameStoreOnly, true);
  assert.deepEqual(res.items.map((i) => i.id), ['p-same-2']);
});

test('isUpsellProductAvailable and isDirectUpsellAddEligible handle digital and service listings accurately', () => {
  const digitalUnlimited = makeProduct({ id: 'd-1', fulfillmentType: 'digital', trackInventory: false, stockQty: 0 });
  const serviceSlotItem = makeProduct({ id: 'sv-1', fulfillmentType: 'service', trackInventory: false, stockQty: 0 });
  assert.equal(isUpsellProductAvailable(digitalUnlimited), true);
  assert.equal(isDirectUpsellAddEligible(digitalUnlimited), true);
  assert.equal(isUpsellProductAvailable(serviceSlotItem), true);
  assert.equal(isDirectUpsellAddEligible(serviceSlotItem), false);
});

test('isDirectUpsellAddEligible excludes multi-variant items so shoppers pick options on the PDP', () => {
  const variantItem = makeProduct({
    id: 'v-1',
    title: 'Runner Sneaker',
    variants: [
      {
        id: 'var-1',
        productId: 'v-1',
        title: 'Crimson / US 9',
        sku: 'RUN-9',
        priceCents: 16500,
        stockQty: 12,
        options: { Color: 'Crimson', Size: 'US 9' },
        imageUrl: null,
        isDefault: true,
      },
    ],
  });
  assert.equal(hasSelectableVariants(variantItem), true);
  assert.equal(isUpsellProductAvailable(variantItem), true);
  assert.equal(isDirectUpsellAddEligible(variantItem), false);

  const picked = pickStoreCartUpsells({
    storeId: 's-1',
    cartProductIds: new Set(['other']),
    candidates: [variantItem],
  });
  assert.equal(picked.items.length, 1);
});
