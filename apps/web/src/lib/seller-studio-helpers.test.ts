import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSellerAssistantWelcome,
  buildStoreSettingsPatch,
  clampShippingProfile,
  countStoreSettingsChanges,
  countUnreadNotifications,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  computeAnalyticsBarPct,
  formatTaxBpsPercent,
  pickNextChatConversationId,
  storeSettingsDraftFromStore,
  validateStoreSettingsDraft,
} from './seller-studio-helpers';
import type { StoreDTO } from '@easyshop/shared';
import type { SellerNotificationDTO } from './studio-api';

function makeStore(overrides: Partial<StoreDTO> = {}): StoreDTO {
  return {
    id: 'store-1',
    ownerId: 'owner-1',
    slug: 'soniclabs-audio',
    name: 'SonicLabs Audio',
    tagline: 'Studio-grade sound, honest prices',
    description: 'Headphones, interfaces and monitors for working producers.',
    categoryId: 'electronics-tech',
    subcategoryId: 'audio-cameras-gadgets',
    logoUrl: 'https://cdn.example.test/logo.png',
    coverUrl: null,
    status: 'active',
    isFeatured: false,
    ratingAvg: 4.5,
    ratingCount: 12,
    followerCount: 30,
    productCount: 3,
    salesCount: 5,
    currency: 'USD',
    seoTitle: null,
    seoDescription: null,
    ogImageUrl: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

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

// --- Store Settings (maintainer audit) -----------------------------------------

test('storeSettingsDraftFromStore normalizes null logo/cover and missing currency', () => {
  const draft = storeSettingsDraftFromStore(makeStore({ logoUrl: null, coverUrl: null, currency: '' }));
  assert.equal(draft.logoUrl, '');
  assert.equal(draft.coverUrl, '');
  assert.equal(draft.currency, 'USD');
});

test('validateStoreSettingsDraft accepts a clean draft with a real taxonomy pair', () => {
  const errors = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore()));
  assert.deepEqual(errors, {});
});

test('validateStoreSettingsDraft reports honest length errors without clamping', () => {
  const draft = storeSettingsDraftFromStore(makeStore({ name: 'S', tagline: 'x'.repeat(161), description: 'y'.repeat(2001) }));
  const errors = validateStoreSettingsDraft(draft);
  assert.match(errors.name ?? '', /at least 2 characters \(currently 1\)/);
  assert.match(errors.tagline ?? '', /160 characters or fewer \(currently 161\)/);
  assert.match(errors.description ?? '', /2000 characters or fewer \(currently 2001\)/);
});

test('validateStoreSettingsDraft rejects invalid category/subcategory pairs', () => {
  const badPair = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ subcategoryId: 'cosmetics-makeup' })));
  assert.match(badPair.subcategoryId ?? '', /does not belong/);
  const missing = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ categoryId: '', subcategoryId: '' })));
  assert.match(missing.categoryId ?? '', /Pick a business category/);
});

test('validateStoreSettingsDraft rejects non-ISO and off-menu currencies (lowercase codes normalize)', () => {
  assert.equal(validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ currency: 'usd' }))).currency, undefined);
  assert.match(validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ currency: 'US' })))?.currency ?? '', /3-letter ISO code/);
  assert.match(validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ currency: 'USDX' })))?.currency ?? '', /3-letter ISO code/);
  assert.match(validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ currency: 'XXX' })))?.currency ?? '', /Currency must be one of/);
});

test('validateStoreSettingsDraft rejects unsafe asset URLs (XSS/data URIs) and overlong URLs', () => {
  const xss = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ logoUrl: 'javascript:alert(1)' })));
  assert.match(xss.logoUrl ?? '', /http\(s\) or relative URL/);
  const dataUrl = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ coverUrl: 'data:image/png;base64,AAAA' })));
  assert.match(dataUrl.coverUrl ?? '', /http\(s\) or relative URL/);
  const tooLong = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ logoUrl: `https://cdn.example.test/${'a'.repeat(2100)}` })));
  assert.match(tooLong.logoUrl ?? '', /2048 characters or fewer/);
  const ok = validateStoreSettingsDraft(storeSettingsDraftFromStore(makeStore({ logoUrl: '/uploads/logo.png', coverUrl: 'https://cdn.example.test/cover.png' })));
  assert.equal(ok.logoUrl, undefined);
  assert.equal(ok.coverUrl, undefined);
});

test('buildStoreSettingsPatch returns null for a clean draft and for whitespace-only edits', () => {
  const store = makeStore();
  assert.equal(buildStoreSettingsPatch(storeSettingsDraftFromStore(store), store), null);
  const whitespace = storeSettingsDraftFromStore(store);
  whitespace.name = '  SonicLabs Audio  ';
  whitespace.description = ' Headphones, interfaces and monitors for working producers. ';
  assert.equal(buildStoreSettingsPatch(whitespace, store), null);
});

test('buildStoreSettingsPatch emits a diff-only trimmed patch including currency normalization', () => {
  const store = makeStore();
  const draft = storeSettingsDraftFromStore(store);
  draft.name = 'SonicLabs Audio Lab';
  draft.currency = 'eur';
  draft.coverUrl = 'https://cdn.example.test/cover.png';
  const patch = buildStoreSettingsPatch(draft, store);
  assert.deepEqual(patch, {
    name: 'SonicLabs Audio Lab',
    coverUrl: 'https://cdn.example.test/cover.png',
    currency: 'EUR',
  });
});

test('buildStoreSettingsPatch expresses asset removal as empty string and counts changes', () => {
  const store = makeStore();
  const draft = storeSettingsDraftFromStore(store);
  draft.logoUrl = '';
  const patch = buildStoreSettingsPatch(draft, store);
  assert.deepEqual(patch, { logoUrl: '' });
  assert.equal(countStoreSettingsChanges(draft, store), 1);
  assert.equal(countStoreSettingsChanges(storeSettingsDraftFromStore(store), store), 0);
});
