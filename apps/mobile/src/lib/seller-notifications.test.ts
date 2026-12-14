import test from 'node:test';
import assert from 'node:assert/strict';
import type { NotificationItem } from '../context/CartContext.js';
import {
  formatNotificationAge,
  sellerNotificationTone,
  sortForSellerFeed,
  splitSellerNotifications,
} from './seller-notifications.js';

function row(overrides: Partial<NotificationItem> & { id: string }): NotificationItem {
  return {
    storeId: null,
    type: 'customer_chat_message',
    title: 't',
    body: '',
    link: null,
    isRead: false,
    createdAt: '2026-12-11T10:00:00.000Z',
    ...overrides,
  };
}

test('seller-work alert types map to the right urgency tones', () => {
  assert.equal(sellerNotificationTone('human_chat_requested'), 'danger');
  assert.equal(sellerNotificationTone('ai_escalation'), 'danger');
  assert.equal(sellerNotificationTone('ai_unavailable'), 'warning');
  assert.equal(sellerNotificationTone('customer_chat_message'), 'primary');
});

test('expected-future seller types (server gap) already classify correctly', () => {
  assert.equal(sellerNotificationTone('new_order'), 'primary');
  assert.equal(sellerNotificationTone('return_requested'), 'warning');
  assert.equal(sellerNotificationTone('quote_requested'), 'warning');
});

test('unknown and shopper types stay neutral, not crashes', () => {
  assert.equal(sellerNotificationTone('order_status_updated'), 'neutral');
  assert.equal(sellerNotificationTone('seller_chat_reply'), 'neutral');
  assert.equal(sellerNotificationTone('totally_new_type_from_server'), 'neutral');
});

test('split puts seller-work alerts in the feed and shopper mail out', () => {
  const rows = [
    row({ id: '1', type: 'human_chat_requested' }),
    row({ id: '2', type: 'order_status_updated' }), // shopper mail
    row({ id: '3', type: 'ai_escalation' }),
    row({ id: '4', type: 'seller_chat_reply' }), // shopper mail
    row({ id: '5', type: 'new_order' }), // expected seller type
  ];
  const { sellerAlerts, shopperMail } = splitSellerNotifications(rows);
  assert.deepEqual(
    sellerAlerts.map((r) => r.id),
    ['1', '3', '5']
  );
  assert.deepEqual(shopperMail.map((r) => r.id), ['2', '4']);
});

test('feed sort: danger first, unread before read, then newest', () => {
  const rows = [
    row({ id: 'a', type: 'customer_chat_message', createdAt: '2026-12-11T09:00:00.000Z' }),
    row({ id: 'b', type: 'ai_escalation', isRead: true }),
    row({ id: 'c', type: 'ai_escalation', createdAt: '2026-12-11T08:00:00.000Z' }),
    row({ id: 'd', type: 'customer_chat_message', createdAt: '2026-12-11T09:30:00.000Z' }),
  ];
  const sorted = sortForSellerFeed(rows).map((r) => r.id);
  // danger (c unread, then b read), then primary newest-first (d, a)
  assert.deepEqual(sorted, ['c', 'b', 'd', 'a']);
  assert.equal(rows[0]?.id, 'a', 'input array is not mutated');
});

test('age formatting buckets and garbage tolerance', () => {
  const now = new Date('2026-12-11T10:00:00.000Z');
  assert.equal(formatNotificationAge('2026-12-11T09:59:30.000Z', now), 'just now');
  assert.equal(formatNotificationAge('2026-12-11T09:31:00.000Z', now), '29m ago');
  assert.equal(formatNotificationAge('2026-12-11T07:00:00.000Z', now), '3h ago');
  assert.equal(formatNotificationAge('2026-12-08T10:00:00.000Z', now), '3d ago');
  assert.equal(formatNotificationAge('2026-11-28T10:00:00.000Z', now), '28 Nov');
  assert.equal(formatNotificationAge('', now), '');
  assert.equal(formatNotificationAge('not-a-date', now), '');
  // future timestamps never render as negative buckets
  assert.equal(formatNotificationAge('2026-12-11T10:00:01.000Z', now), 'just now');
});
