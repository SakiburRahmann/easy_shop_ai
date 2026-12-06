import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAdminUsers, normalizeModeration } from './normalize';
import {
  countUnreadNotifications,
  formatUnreadBadge,
  mergeNotification,
} from './notification-helpers';

test('normalizeModeration maps storeReviews with storeSlug and productSlug', () => {
  const queue = normalizeModeration({
    reviews: [
      {
        id: 'r1',
        status: 'hidden',
        title: 'Damaged box',
        body: 'Package arrived crushed',
        rating: 2,
        products: { title: 'Wireless Mic', slug: 'wireless-mic' },
        profiles: { full_name: 'Sam' },
      },
    ],
    storeReviews: [
      {
        id: 'sr1',
        status: 'flagged',
        title: 'Great shop',
        body: 'Fast dispatch',
        rating: 5,
        stores: { name: 'Atelier Kuro', slug: 'atelier-kuro' },
        profiles: { full_name: 'Mia' },
      },
    ],
    questions: [],
  });

  assert.equal(queue.reviews[0]?.status, 'hidden');
  assert.equal(queue.reviews[0]?.productSlug, 'wireless-mic');
  assert.equal(queue.storeReviews.length, 1);
  assert.equal(queue.storeReviews[0]?.kind, 'store-review');
  assert.equal(queue.storeReviews[0]?.storeName, 'Atelier Kuro');
  assert.equal(queue.storeReviews[0]?.storeSlug, 'atelier-kuro');
  assert.equal(queue.storeReviews[0]?.authorName, 'Mia');
});

test('normalizeAdminUsers sanitizes roles and counts', () => {
  const users = normalizeAdminUsers([
    { id: 'u1', email: 'a@example.com', full_name: 'Alice', role: 'super_admin', store_count: 2, order_count: 5 },
    { id: 'u2', email: 'b@example.com', fullName: 'Bob', role: 'unknown', storeCount: 0, orderCount: 1 },
    { email: 'missing-id@example.com' },
  ]);

  assert.equal(users.length, 2);
  assert.equal(users[0]?.role, 'super_admin');
  assert.equal(users[0]?.storeCount, 2);
  assert.equal(users[1]?.role, 'customer');
  assert.equal(users[1]?.orderCount, 1);
});

test('notification helpers count unread, cap badge at 9+, and merge realtime rows without duplicates', () => {
  const base = [
    { id: 'n1', type: 'order', title: 'Shipped', body: '', link: null, isRead: false, createdAt: '2026-12-06', storeId: null },
    { id: 'n2', type: 'chat', title: 'Reply', body: '', link: null, isRead: true, createdAt: '2026-12-05', storeId: null },
  ];
  assert.equal(countUnreadNotifications(base), 1);
  assert.equal(formatUnreadBadge(0), '');
  assert.equal(formatUnreadBadge(5), '5');
  assert.equal(formatUnreadBadge(14), '9+');

  const updated = mergeNotification(base, { ...base[0]!, isRead: true });
  assert.equal(updated.length, 2);
  assert.equal(countUnreadNotifications(updated), 0);

  const prepended = mergeNotification(updated, {
    id: 'n3',
    type: 'nudge',
    title: 'Promo',
    body: '',
    link: '/cart',
    isRead: false,
    createdAt: '2026-12-06T01:00:00Z',
    storeId: null,
  });
  assert.equal(prepended[0]?.id, 'n3');
  assert.equal(prepended.length, 3);
});
