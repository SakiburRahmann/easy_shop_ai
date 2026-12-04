import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyCart,
  normalizeAdminOverview,
  normalizeCart,
  normalizeCheckoutOrders,
  normalizeFollowing,
  normalizeModeration,
  normalizeNotifications,
  normalizeOrder,
  normalizeOrdersPage,
  normalizePage,
  normalizeWishlist,
} from './normalize';

const cartItem = {
  id: 'ci_1',
  storeId: 'st_1',
  productId: 'p_1',
  variantId: null,
  quantity: 2,
  unitPriceCents: 1500,
  lineTotalCents: 3000,
  fulfillmentType: 'physical',
  serviceSlot: null,
  product: { id: 'p_1', slug: 'mug', title: 'Mug', images: ['https://img.example/mug.jpg'], stockQty: 5, trackInventory: true },
  variant: null,
};

test('normalizeCart keeps a well-formed cart and fills nothing in', () => {
  const cart = normalizeCart({
    id: 'cart_1',
    items: [cartItem],
    stores: [
      {
        store: { id: 'st_1', slug: 'atelier', name: 'Atelier', logoUrl: null, currency: 'USD' },
        shippingProfile: { flatRateCents: 500, freeShippingThresholdCents: 10000, estimatedDays: '3-5 days', taxRateBps: 0 },
        items: [cartItem],
        subtotalCents: 3000,
        discountCents: 0,
        shippingCents: 500,
        taxCents: 0,
        totalCents: 3500,
      },
    ],
    totals: { itemCount: 2, subtotalCents: 3000, discountCents: 0, shippingCents: 500, taxCents: 0, totalCents: 3500 },
  });
  assert.equal(cart.id, 'cart_1');
  assert.equal(cart.items.length, 1);
  assert.equal(cart.stores[0]?.store.slug, 'atelier');
  assert.equal(cart.stores[0]?.shippingProfile?.freeShippingThresholdCents, 10000);
  assert.equal(cart.totals.totalCents, 3500);
});

test('normalizeCart groups flat items when the server omits store groups', () => {
  const cart = normalizeCart({ items: [cartItem, { ...cartItem, id: 'ci_2', storeId: 'st_2', quantity: 1, lineTotalCents: 1500 }] });
  assert.equal(cart.stores.length, 2);
  assert.equal(cart.stores[0]?.items.length, 1);
  assert.equal(cart.totals.itemCount, 3);
  assert.equal(cart.totals.subtotalCents, 4500);
});

test('normalizeCart survives empty or broken payloads', () => {
  assert.deepEqual(normalizeCart(null), emptyCart());
  assert.deepEqual(normalizeCart('nope'), emptyCart());
  assert.deepEqual(normalizeCart({ items: 'x', stores: null }).items, []);
  const cart = normalizeCart({ items: [{ id: 'ci_1', productId: 'p_1', storeId: 'st_1' }], totals: { itemCount: 'bad' } });
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.quantity, 1);
  assert.equal(cart.items[0]?.product.title, 'Product');
  assert.equal(cart.totals.itemCount, 1);
});

test('normalizeCart sums server store totals when totals are missing', () => {
  const cart = normalizeCart({
    items: [cartItem],
    stores: [{ store: { id: 'st_1', slug: 's', name: 'S' }, items: [], subtotalCents: 3000, discountCents: 300, shippingCents: 500, taxCents: 27, totalCents: 3227 }],
  });
  assert.equal(cart.stores[0]?.items.length, 1);
  assert.equal(cart.totals.totalCents, 3227);
  assert.equal(cart.totals.discountCents, 300);
});

const order = {
  id: 'o_1',
  orderNumber: 'ES-1',
  customerId: 'u_1',
  storeId: 'st_1',
  storeName: 'Atelier',
  storeSlug: 'atelier',
  status: 'confirmed',
  paymentMethod: 'simulated_card',
  paymentStatus: 'paid',
  subtotalCents: 3000,
  discountCents: 0,
  shippingCents: 500,
  taxCents: 0,
  totalCents: 3500,
  discountCode: null,
  shippingAddress: { city: 'London' },
  trackingNumber: null,
  notes: null,
  items: [{ id: 'oi_1', productId: 'p_1', variantId: null, title: 'Mug', variantTitle: null, fulfillmentType: 'physical', quantity: 2, unitPriceCents: 1500, lineTotalCents: 3000, digitalDownloadUrl: null, serviceSlot: null }],
  createdAt: '2026-12-04T10:00:00Z',
  updatedAt: '2026-12-04T10:00:00Z',
};

test('normalizeOrdersPage handles an array plus meta and wrapped lists', () => {
  const direct = normalizeOrdersPage([order], { page: 1, limit: 10, total: 21, totalPages: 3 }, 1, 10);
  assert.equal(direct.items.length, 1);
  assert.equal(direct.items[0]?.storeName, 'Atelier');
  assert.deepEqual(direct.meta, { page: 1, limit: 10, total: 21, totalPages: 3 });

  const wrapped = normalizeOrdersPage({ orders: [order] }, undefined, 2, 24);
  assert.equal(wrapped.items.length, 1);
  assert.equal(wrapped.meta.page, 2);
  assert.equal(wrapped.meta.total, 1);
  assert.equal(wrapped.meta.totalPages, 1);
});

test('normalizeOrder fills defaults and drops broken rows', () => {
  assert.equal(normalizeOrder(null), null);
  assert.equal(normalizeOrder({ status: 'pending' }), null);
  const partial = normalizeOrder({ id: 'o_2', items: 'x', totalCents: 999 }) ?? null;
  assert.ok(partial);
  assert.equal(partial.status, 'pending');
  assert.equal(partial.paymentMethod, 'cod');
  assert.equal(partial.paymentStatus, 'pending');
  assert.equal(partial.orderNumber, 'o_2');
  assert.deepEqual(partial.items, []);
  assert.equal(partial.totalCents, 999);
});

test('normalizeCheckoutOrders accepts the documented and the fallback shapes', () => {
  assert.equal(normalizeCheckoutOrders({ orders: [order] }).length, 1);
  assert.equal(normalizeCheckoutOrders([order, order]).length, 2);
  assert.equal(normalizeCheckoutOrders(order).length, 1);
  assert.deepEqual(normalizeCheckoutOrders(undefined), []);
});

test('wishlist and following accept bare rows or wrappers', () => {
  const product = { id: 'p_1', slug: 'mug', title: 'Mug', priceCents: 1500 };
  const bare = normalizeWishlist([product]);
  assert.equal(bare[0]?.productId, 'p_1');
  assert.ok(bare[0]?.product);
  const wrapped = normalizeWishlist({ items: [{ productId: 'p_1', createdAt: '2026-12-04', product }] });
  assert.equal(wrapped[0]?.createdAt, '2026-12-04');
  assert.equal(wrapped[0]?.product?.title, 'Mug');
  assert.deepEqual(normalizeWishlist(null), []);

  const store = { id: 'st_1', slug: 'atelier', name: 'Atelier' };
  assert.equal(normalizeFollowing([store])[0]?.storeId, 'st_1');
  assert.equal(normalizeFollowing({ stores: [{ storeId: 'st_1', store }] })[0]?.store?.name, 'Atelier');
});

test('notifications map snake_case rows', () => {
  const rows = normalizeNotifications([{ id: 'n_1', type: 'order_status', title: 'Shipped', body: 'On its way', is_read: false, created_at: '2026-12-04', link: '/orders/o_1', store_id: 'st_1' }]);
  assert.equal(rows[0]?.isRead, false);
  assert.equal(rows[0]?.createdAt, '2026-12-04');
  assert.equal(rows[0]?.link, '/orders/o_1');
  assert.equal(normalizeNotifications([{ title: 'no id' }]).length, 0);
});

test('admin overview and moderation queue', () => {
  const overview = normalizeAdminOverview({ totalUsers: 12, totalStores: 4, activeStores: 3, totalOrders: 9, totalGmvCents: 120000 });
  assert.deepEqual(overview, {
    totalUsers: 12,
    totalStores: 4,
    activeStores: 3,
    totalOrders: 9,
    totalGmvCents: 120000,
    flaggedReviewsCount: 0,
    flaggedQnaCount: 0,
  });
  assert.equal(normalizeAdminOverview(null).totalOrders, 0);

  const queue = normalizeModeration({
    reviews: [{ id: 'r_1', status: 'flagged', title: 'Late delivery', body: 'Took weeks', rating: 1, product: { title: 'Mug' } }],
    questions: [{ id: 'q_1', status: 'flagged', question: 'Is it dishwasher safe?', productId: 'p_1' }],
  });
  assert.equal(queue.reviews[0]?.productName, 'Mug');
  assert.equal(queue.reviews[0]?.rating, 1);
  assert.equal(queue.questions[0]?.title, 'Is it dishwasher safe?');
  assert.equal(queue.questions[0]?.body, 'Is it dishwasher safe?');
});

test('moderation rows arrive as raw table rows joined with the author and product', () => {
  const queue = normalizeModeration({
    reviews: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        product_id: 'p_1',
        user_id: 'u_1',
        rating: 2,
        title: 'Arrived late',
        body: 'Took two weeks',
        status: 'flagged',
        created_at: '2026-12-04T10:00:00Z',
        profiles: { full_name: 'Ada Lovelace' },
        products: { title: 'Enamel Mug' },
      },
    ],
    questions: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        product_id: 'p_1',
        question: 'Is it dishwasher safe?',
        answer: null,
        status: 'published',
        created_at: '2026-12-03T10:00:00Z',
      },
    ],
  });
  assert.equal(queue.reviews[0]?.kind, 'product-review');
  assert.equal(queue.reviews[0]?.authorName, 'Ada Lovelace');
  assert.equal(queue.reviews[0]?.productName, 'Enamel Mug');
  assert.equal(queue.reviews[0]?.productId, 'p_1');
  assert.equal(queue.reviews[0]?.status, 'flagged');
  assert.equal(queue.questions[0]?.kind, 'qna');
  assert.equal(queue.questions[0]?.body, 'Is it dishwasher safe?');
  assert.equal(queue.questions[0]?.rating, null);
});

test('wishlist and following arrive wrapped, checkout as { orders }', () => {
  const product = { id: 'p_1', slug: 'mug', title: 'Mug', images: [], stockQty: 1, trackInventory: true };
  const wishlist = normalizeWishlist({ products: [product] });
  assert.equal(wishlist[0]?.productId, 'p_1');
  assert.equal(wishlist[0]?.product?.title, 'Mug');
  assert.deepEqual(normalizeWishlist({ saved: true }), []);

  const following = normalizeFollowing({ stores: [{ id: 's_1', slug: 'acme', name: 'Acme' }] });
  assert.equal(following[0]?.storeId, 's_1');
  assert.equal(following[0]?.store?.name, 'Acme');

  const order = { id: 'o_1', orderNumber: 'ES-1', status: 'confirmed', totalCents: 100, items: [] };
  assert.equal(normalizeCheckoutOrders({ orders: [order] })[0]?.id, 'o_1');
});

test('normalizePage returns a usable meta object even without a server meta', () => {
  const page = normalizePage([1, 2, 3], undefined, 1, 2);
  assert.deepEqual(page.meta, { page: 1, limit: 2, total: 3, totalPages: 2 });
  assert.equal(normalizePage({ data: [{ id: 'a' }] }).items.length, 1);
  assert.deepEqual(normalizePage(undefined).items, []);
});
