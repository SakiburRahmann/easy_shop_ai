import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateStoreCustomers,
  buildQuoteNotificationLink,
  isReturnTransitionAllowed,
  isSellerOrderTransitionAllowed,
} from './seller-metrics.js';

test('isSellerOrderTransitionAllowed blocks transitions out of cancelled or refunded', () => {
  assert.equal(isSellerOrderTransitionAllowed('pending', 'confirmed'), true);
  assert.equal(isSellerOrderTransitionAllowed('confirmed', 'cancelled'), true);
  assert.equal(isSellerOrderTransitionAllowed('delivered', 'cancelled'), true);
  assert.equal(isSellerOrderTransitionAllowed('cancelled', 'confirmed'), false);
  assert.equal(isSellerOrderTransitionAllowed('cancelled', 'cancelled'), false);
  assert.equal(isSellerOrderTransitionAllowed('refunded', 'shipped'), false);
});

test('isReturnTransitionAllowed blocks double-refund and rejected-to-refunded', () => {
  assert.equal(isReturnTransitionAllowed('requested', 'approved'), true);
  assert.equal(isReturnTransitionAllowed('approved', 'refunded'), true);
  assert.equal(isReturnTransitionAllowed('refunded', 'refunded'), false);
  assert.equal(isReturnTransitionAllowed('refunded', 'approved'), false);
  assert.equal(isReturnTransitionAllowed('rejected', 'refunded'), false);
});

test('buildQuoteNotificationLink prefers encoded product slug and falls back to /orders', () => {
  assert.equal(buildQuoteNotificationLink('anc-studio-headphones'), '/product/anc-studio-headphones');
  assert.equal(buildQuoteNotificationLink(null), '/orders');
  assert.equal(buildQuoteNotificationLink(''), '/orders');
});

test('aggregateStoreCustomers excludes cancelled and refunded orders from lifetimeSpendCents', () => {
  const customers = aggregateStoreCustomers([
    {
      customer_id: 'cust-1',
      status: 'delivered',
      total_cents: 5000,
      created_at: '2026-12-02T10:00:00Z',
      profiles: { email: 'a@example.com', full_name: 'Alice', phone: null },
    },
    {
      customer_id: 'cust-1',
      status: 'cancelled',
      total_cents: 9900,
      created_at: '2026-12-03T10:00:00Z',
      profiles: { email: 'a@example.com', full_name: 'Alice', phone: null },
    },
    {
      customer_id: 'cust-1',
      status: 'refunded',
      total_cents: 2500,
      created_at: '2026-12-01T10:00:00Z',
      profiles: { email: 'a@example.com', full_name: 'Alice', phone: null },
    },
    {
      customer_id: 'cust-2',
      status: 'cancelled',
      total_cents: 4200,
      created_at: '2026-12-04T10:00:00Z',
      profiles: { email: 'b@example.com', full_name: 'Bob', phone: '+1555' },
    },
  ]);

  assert.equal(customers.length, 2);
  assert.equal(customers[0]?.ordersCount, 3);
  assert.equal(customers[0]?.lifetimeSpendCents, 5000);
  assert.equal(customers[0]?.lastOrderAt, '2026-12-03T10:00:00Z');
  assert.equal(customers[1]?.ordersCount, 1);
  assert.equal(customers[1]?.lifetimeSpendCents, 0);
});
