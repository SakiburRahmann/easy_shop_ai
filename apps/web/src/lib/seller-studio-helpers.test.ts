import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSellerAssistantWelcome,
  clampShippingProfile,
  countUnreadNotifications,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  computeAnalyticsBarPct,
  formatTaxBpsPercent,
  pickNextChatConversationId,
} from './seller-studio-helpers';
import type { SellerNotificationDTO } from './studio-api';

test('clampShippingProfile normalizes blank strings and clamps negative/excess rates', () => {
  const clamped = clampShippingProfile({
    id: 'ship-1',
    storeId: 'store-1',
    name: '  ',
    region: ' ',
    flatRateCents: -400,
    freeShippingThresholdCents: -10,
    estimatedDays: '',
    taxRateBps: 9999,
    localPickupEnabled: true,
  });
  assert.equal(clamped.name, 'Standard Shipping');
  assert.equal(clamped.region, 'Domestic');
  assert.equal(clamped.estimatedDays, '3–5 business days');
  assert.equal(clamped.flatRateCents, 0);
  assert.equal(clamped.freeShippingThresholdCents, 0);
  assert.equal(clamped.taxRateBps, 5000);
});

test('notification read helpers update individual and bulk read states cleanly', () => {
  const sample: SellerNotificationDTO[] = [
    {
      id: 'n1',
      title: 'Order #1',
      body: 'Confirmed',
      kind: 'order',
      isRead: false,
      linkUrl: null,
      createdAt: '2026-12-05T00:00:00Z',
    },
    {
      id: 'n2',
      title: 'Chat Escalation',
      body: 'Needs review',
      kind: 'chat',
      isRead: false,
      linkUrl: null,
      createdAt: '2026-12-05T00:01:00Z',
    },
  ];
  assert.equal(countUnreadNotifications(sample), 2);
  const oneRead = markNotificationReadInList(sample, 'n1');
  assert.equal(countUnreadNotifications(oneRead), 1);
  assert.equal(oneRead[0]?.isRead, true);
  assert.equal(oneRead[1]?.isRead, false);

  const allRead = markAllNotificationsReadInList(oneRead);
  assert.equal(countUnreadNotifications(allRead), 0);
  assert.equal(allRead.every((n) => n.isRead), true);
});

test('pickNextChatConversationId resets stale selection when switching stores', () => {
  assert.equal(pickNextChatConversationId('c-old', ['c-new-1', 'c-new-2']), 'c-new-1');
  assert.equal(pickNextChatConversationId('c-new-2', ['c-new-1', 'c-new-2']), 'c-new-2');
  assert.equal(pickNextChatConversationId('c-old', []), null);
});

test('buildSellerAssistantWelcome includes active store name', () => {
  const msg = buildSellerAssistantWelcome('SonicLabs Audio');
  assert.ok(msg.includes('SonicLabs Audio'));
});


test('computeAnalyticsBarPct handles zero, normal, and clamped values', () => {
  assert.equal(computeAnalyticsBarPct(0, 1000), 4);
  assert.equal(computeAnalyticsBarPct(500, 0), 4);
  assert.equal(computeAnalyticsBarPct(100, 10000), 8);
  assert.equal(computeAnalyticsBarPct(5000, 10000), 50);
  assert.equal(computeAnalyticsBarPct(25000, 10000), 100);
});

test('formatTaxBpsPercent formats basis points accurately with clamping', () => {
  assert.equal(formatTaxBpsPercent(0), '0.00%');
  assert.equal(formatTaxBpsPercent(825), '8.25%');
  assert.equal(formatTaxBpsPercent(9000), '50.00%');
});
