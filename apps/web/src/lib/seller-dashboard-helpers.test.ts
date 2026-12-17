import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderDTO, ProductDTO } from '@easyshop/shared';
import {
  computeCatalogSummary,
  computeChecklistProgress,
  computeOrderPipeline,
  computeRevenueTrend,
  filterOrders,
  filterProducts,
  findLowStockEditTarget,
  getOrderStatusBadgeTone,
  lowStockBadgeTone,
} from './seller-dashboard-helpers';

function makeOrder(overrides: Partial<OrderDTO> = {}): OrderDTO {
  return {
    id: 'ord-1',
    orderNumber: 'ES-1001',
    customerId: 'cust-1',
    storeId: 'store-1',
    status: 'pending',
    paymentMethod: 'simulated_card',
    paymentStatus: 'paid',
    subtotalCents: 10000,
    discountCents: 0,
    shippingCents: 800,
    taxCents: 500,
    totalCents: 11300,
    discountCode: null,
    shippingAddress: null,
    trackingNumber: null,
    notes: null,
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        variantId: null,
        title: 'Merino Overcoat',
        variantTitle: null,
        fulfillmentType: 'physical',
        quantity: 1,
        unitPriceCents: 10000,
        lineTotalCents: 10000,
        digitalDownloadUrl: null,
        serviceSlot: null,
      },
    ],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

function makeProduct(overrides: Partial<ProductDTO> = {}): ProductDTO {
  return {
    id: 'prod-1',
    storeId: 'store-1',
    slug: 'merino-overcoat',
    title: 'Merino Overcoat',
    subtitle: 'Heavyweight wool',
    description: 'Tailored coat',
    brand: 'Atelier Kuro',
    fulfillmentType: 'physical',
    categoryId: 'fashion-apparel',
    subcategoryId: 'clothing-store',
    priceCents: 24500,
    compareAtPriceCents: null,
    stockQty: 20,
    trackInventory: true,
    serviceSlots: [],
    wholesaleTiers: [],
    images: [],
    specs: {},
    tags: ['outerwear'],
    status: 'active',
    isFeatured: false,
    ratingAvg: 4.9,
    ratingCount: 10,
    salesCount: 12,
    createdAt: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

test('computeChecklistProgress calculates completion percentage and next pending step', () => {
  const res = computeChecklistProgress([
    { id: '1', label: 'Create store', done: true, targetTab: 'home' },
    { id: '2', label: 'Add product', done: false, targetTab: 'products' },
    { id: '3', label: 'Customize theme', done: false, targetTab: 'online-store' },
  ]);
  assert.equal(res.completed, 1);
  assert.equal(res.total, 3);
  assert.equal(res.pct, 33);
  assert.equal(res.nextStep?.id, '2');

  const empty = computeChecklistProgress([]);
  assert.equal(empty.pct, 100);
  assert.equal(empty.nextStep, null);
});

test('computeOrderPipeline tallies fulfillment stages and needsAttention correctly', () => {
  const orders = [
    makeOrder({ id: '1', status: 'pending' }),
    makeOrder({ id: '2', status: 'confirmed' }),
    makeOrder({ id: '3', status: 'processing' }),
    makeOrder({ id: '4', status: 'shipped' }),
    makeOrder({ id: '5', status: 'delivered' }),
    makeOrder({ id: '6', status: 'cancelled' }),
  ];
  const pipeline = computeOrderPipeline(
    orders,
    [
      {
        id: 'ret-1',
        orderId: '5',
        customerId: 'c1',
        reason: 'Size',
        status: 'requested',
        refundCents: 1000,
        sellerNote: null,
        createdAt: '2026-12-01T10:00:00Z',
      },
    ],
    [
      {
        id: 'q-1',
        storeId: 's1',
        productId: null,
        customerName: 'Sam',
        customerEmail: 'sam@example.com',
        quantity: 20,
        targetPriceCents: 1500,
        quotedUnitCents: null,
        status: 'requested',
        notes: 'Bulk',
        sellerResponse: null,
        createdAt: '2026-12-01T10:00:00Z',
      },
    ],
    [{ id: 'ab-1', itemCount: 2, subtotalCents: 5000, updatedAt: '2026-12-01T10:00:00Z', isGuest: false, items: [{ title: 'Widget', qty: 2 }] }],
  );

  assert.equal(pipeline.awaitingFulfillment, 2);
  assert.equal(pipeline.processing, 1);
  assert.equal(pipeline.shipped, 1);
  assert.equal(pipeline.delivered, 1);
  assert.equal(pipeline.cancelledOrRefunded, 1);
  assert.equal(pipeline.returnsOpen, 1);
  assert.equal(pipeline.quotesPending, 1);
  assert.equal(pipeline.abandonedCount, 1);
  assert.equal(pipeline.needsAttention, 5);
});

test('computeCatalogSummary identifies low-stock and out-of-stock physical items', () => {
  const summary = computeCatalogSummary([
    makeProduct({ id: '1', stockQty: 25, status: 'active' }),
    makeProduct({ id: '2', stockQty: 3, status: 'active' }),
    makeProduct({ id: '3', stockQty: 0, status: 'draft' }),
    makeProduct({ id: '4', fulfillmentType: 'digital', trackInventory: false, stockQty: 0 }),
    makeProduct({ id: '5', fulfillmentType: 'service', trackInventory: false, stockQty: 0 }),
  ]);
  assert.equal(summary.total, 5);
  assert.equal(summary.active, 4);
  assert.equal(summary.draft, 1);
  assert.equal(summary.lowStockCount, 1);
  assert.equal(summary.outOfStockCount, 1);
  assert.equal(summary.physicalCount, 3);
  assert.equal(summary.digitalCount, 1);
  assert.equal(summary.serviceCount, 1);
});

test('filterOrders and filterProducts filter by status and search query cleanly', () => {
  const orders = [
    makeOrder({ id: '1', orderNumber: 'ES-9001', status: 'pending', trackingNumber: 'UPS-111' }),
    makeOrder({ id: '2', orderNumber: 'ES-9002', status: 'delivered', trackingNumber: 'FEDEX-222' }),
  ];
  assert.equal(filterOrders(orders, { status: 'active' }).length, 1);
  assert.equal(filterOrders(orders, { query: 'fedex' }).length, 1);
  assert.equal(filterOrders(orders, { query: 'overcoat', status: 'pending' }).length, 1);

  const products = [
    makeProduct({ id: '1', title: 'Wool Overcoat', fulfillmentType: 'physical', status: 'active' }),
    makeProduct({ id: '2', title: 'Design Kit', fulfillmentType: 'digital', status: 'draft', tags: ['figma'] }),
  ];
  assert.equal(filterProducts(products, { fulfillment: 'digital' }).length, 1);
  assert.equal(filterProducts(products, { status: 'draft', query: 'figma' }).length, 1);
});

test('computeRevenueTrend computes totals, peak, and half-period delta', () => {
  const trend = computeRevenueTrend([
    { date: 'Dec 1', revenueCents: 10000, orders: 1 },
    { date: 'Dec 2', revenueCents: 10000, orders: 1 },
    { date: 'Dec 3', revenueCents: 15000, orders: 2 },
    { date: 'Dec 4', revenueCents: 15000, orders: 2 },
  ]);
  assert.equal(trend.totalCents, 50000);
  assert.equal(trend.totalOrders, 6);
  assert.equal(trend.maxRevenueCents, 15000);
  assert.equal(trend.deltaPct, 50);
});

test('getOrderStatusBadgeTone returns non-purple semantic classes for all statuses', () => {
  const statuses = [
    'pending',
    'confirmed',
    'processing',
    'shipped',
    'delivered',
    'cancelled',
    'refund_requested',
    'refunded',
  ] as const;
  for (const st of statuses) {
    const tone = getOrderStatusBadgeTone(st);
    assert.ok(tone.label.length > 0);
    assert.ok(!tone.className.includes('purple') && !tone.className.includes('indigo'));
  }
});

test('lowStockBadgeTone: zero is out-of-stock, positive shows the count', () => {
  const out = lowStockBadgeTone(0);
  assert.equal(out.label, 'Out of stock');
  assert.ok(out.className.includes('rose'));

  const low = lowStockBadgeTone(3);
  assert.equal(low.label, '3 left');
  assert.ok(low.className.includes('amber'));

  // Hostile inputs clamp to zero, never go negative.
  assert.equal(lowStockBadgeTone(-5).label, 'Out of stock');
  assert.equal(lowStockBadgeTone(Number.NaN).label, 'Out of stock');
  assert.equal(lowStockBadgeTone(1.9).label, '1 left');
});

test('findLowStockEditTarget: loaded product opens the editor, lean row does not fake it', () => {
  const loaded = [{ id: 'p1' }, { id: 'p2' }];
  assert.equal(findLowStockEditTarget('p2', loaded), loaded[1]);
  assert.equal(findLowStockEditTarget('missing', loaded), null);
});
