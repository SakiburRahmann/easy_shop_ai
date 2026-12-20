import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorefrontShareLink,
  computeAnalyticsSummary,
  computeChatDeflectionPct,
  computeProductSharePct,
  computeSeoReadinessScore,
  countChatsByMode,
  filterAgencyTemplates,
  filterNotificationsByTab,
  filterSellerChats,
  filterSellerContents,
  getStoreInitials,
  ogPreviewSrc,
  buildHoursRowsUi,
  buildBusinessInfoPayload,
  validateBusinessInfo,
  type ChatThreadItem,
} from './seller-growth-helpers';
import { AGENCY_TEMPLATES } from './templates';
import type { AnalyticsPayload, SellerNotificationDTO, StoreContentDTO } from './studio-api';

test('computeSeoReadinessScore evaluates title, description, OG image, and slug cleanly', () => {
  const strong = computeSeoReadinessScore({
    seoTitle: 'Atelier Kuro — Architectural Menswear & Wool Essentials',
    seoDescription:
      'Discover small-batch Japanese cotton tees, merino coats, and structured leather goods crafted for everyday longevity.',
    ogImageUrl: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04',
    storeSlug: 'atelier-kuro',
  });
  assert.equal(strong.score, 100);
  assert.equal(strong.grade, 'Strong');
  assert.equal(strong.checks.every((c) => c.passed), true);

  const weak = computeSeoReadinessScore({
    seoTitle: 'Shop',
    seoDescription: 'Short desc',
    ogImageUrl: '',
    storeSlug: 'bad slug!',
  });
  assert.equal(weak.score, 0);
  assert.equal(weak.grade, 'Needs work');
});

test('filterSellerChats and countChatsByMode handle mode tabs and search queries', () => {
  const baseConv = {
    id: 'c1',
    storeId: 's1',
    customerId: 'u1',
    customerName: 'Clara Hendricks',
    mode: 'escalated' as const,
    escalatedReason: 'Sizing question on overcoat',
    unreadBySeller: 1,
    unreadByCustomer: 0,
    lastMessageAt: '2026-12-09T10:00:00Z',
  };
  const threads: ChatThreadItem[] = [
    {
      conversation: baseConv,
      messages: [
        {
          id: 'm1',
          conversationId: 'c1',
          senderId: 'u1',
          senderRole: 'customer',
          content: 'Does the merino coat run true to size?',
          metadata: {},
          createdAt: '2026-12-09T10:00:00Z',
        },
      ],
    },
    {
      conversation: { ...baseConv, id: 'c2', customerName: 'Marcus Vance', mode: 'ai', escalatedReason: null },
      messages: [
        {
          id: 'm2',
          conversationId: 'c2',
          senderId: 'ai',
          senderRole: 'store_ai',
          content: 'Shipping takes 3-5 business days.',
          metadata: {},
          createdAt: '2026-12-09T09:30:00Z',
        },
      ],
    },
  ];

  const counts = countChatsByMode(threads);
  assert.deepEqual(counts, { all: 2, escalated: 1, human: 0, ai: 1 });
  assert.equal(filterSellerChats(threads, 'escalated', '').length, 1);
  assert.equal(filterSellerChats(threads, 'all', 'merino').length, 1);
  assert.equal(filterSellerChats(threads, 'ai', 'marcus').length, 1);
  assert.equal(filterSellerChats(threads, 'human', '').length, 0);
});

test('filterSellerContents and filterNotificationsByTab filter cleanly', () => {
  const contents: StoreContentDTO[] = [
    {
      id: '1',
      storeId: 's1',
      kind: 'announcement',
      slug: 'winter-drop',
      title: 'Winter Capsule Live',
      body: 'Free express shipping over $150.',
      mediaUrl: null,
      mimeType: null,
      isPublished: true,
      createdAt: '2026-12-09T10:00:00Z',
    },
    {
      id: '2',
      storeId: 's1',
      kind: 'policy',
      slug: 'returns',
      title: '30-Day Returns',
      body: 'Hassle-free returns on unworn items.',
      mediaUrl: null,
      mimeType: null,
      isPublished: true,
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  assert.equal(filterSellerContents(contents, 'policy', '').length, 1);
  assert.equal(filterSellerContents(contents, 'all', 'express').length, 1);

  const notifs: SellerNotificationDTO[] = [
    {
      id: 'n1',
      title: 'Escalation',
      body: 'Needs reply',
      kind: 'chat_escalation',
      isRead: false,
      linkUrl: null,
      createdAt: '2026-12-09T10:00:00Z',
    },
    {
      id: 'n2',
      title: 'Order paid',
      body: 'Order #123',
      kind: 'new_order',
      isRead: true,
      linkUrl: null,
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  assert.equal(filterNotificationsByTab(notifs, 'unread').length, 1);
  assert.equal(filterNotificationsByTab(notifs, 'escalations').length, 1);
  assert.equal(filterNotificationsByTab(notifs, 'commerce').length, 1);
});

test('computeAnalyticsSummary computes AOV, peak day, and windowed series', () => {
  const payload: AnalyticsPayload = {
    liveVisitorsCount: 14,
    conversionRatePct: 3.8,
    revenueCents30d: 100000,
    ordersCount30d: 10,
    funnel: {
      pageViews: 1000,
      productViews: 400,
      addToCarts: 80,
      checkoutStarts: 30,
      ordersCompleted: 10,
    },
    chatMetrics: { totalConversations: 12, aiHandled: 9, humanOrEscalated: 3 },
    timeseries: [
      { date: 'Dec 01', revenueCents: 20000, orders: 2 },
      { date: 'Dec 02', revenueCents: 50000, orders: 5 },
      { date: 'Dec 03', revenueCents: 30000, orders: 3 },
    ],
    topProducts: [],
  };

  const summary = computeAnalyticsSummary(payload, 7);
  assert.equal(summary.averageOrderValueCents, 10000);
  assert.equal(summary.peakPoint?.date, 'Dec 02');
  assert.equal(summary.windowRevenueCents, 100000);
  assert.equal(computeProductSharePct(50000, 100000), 50);
  assert.equal(computeProductSharePct(0, 100000), 0);
});

test('filterAgencyTemplates, buildStorefrontShareLink, and getStoreInitials work across presets', () => {
  assert.ok(AGENCY_TEMPLATES.length >= 20);
  const fashion = filterAgencyTemplates(AGENCY_TEMPLATES, 'fashion-apparel', '');
  assert.ok(fashion.length >= 1);
  assert.equal(fashion.every((t) => t.categoryId === 'fashion-apparel'), true);
  assert.equal(buildStorefrontShareLink('https://easyshopai.pages.dev/', '/atelier-kuro'), 'https://easyshopai.pages.dev/store/atelier-kuro');
  assert.equal(getStoreInitials({ name: 'Atelier Kuro' }), 'AK');
});

test('computeChatDeflectionPct is honest for zero conversations and clamps bad inputs', () => {
  assert.equal(computeChatDeflectionPct({ totalConversations: 0, aiHandled: 0, humanOrEscalated: 0 }), 0);
  assert.equal(computeChatDeflectionPct({ totalConversations: 47, aiHandled: 39, humanOrEscalated: 8 }), 83);
  assert.equal(computeChatDeflectionPct({ totalConversations: 4, aiHandled: 1, humanOrEscalated: 3 }), 25);
  assert.equal(computeChatDeflectionPct({ totalConversations: 10, aiHandled: 99, humanOrEscalated: 0 }), 100);
  assert.equal(computeChatDeflectionPct({ totalConversations: 10, aiHandled: -5, humanOrEscalated: 15 }), 0);
  assert.equal(computeChatDeflectionPct(undefined as unknown as { totalConversations: number; aiHandled: number; humanOrEscalated: number }), 0);
});

test('ogPreviewSrc passes safe image URLs and refuses every scheme and protocol spoof form (CODEQL-REMAINING #2)', () => {
  // Safe inputs survive unchanged: remote http(s), relative path, raster data URL.
  assert.equal(ogPreviewSrc('https://images.unsplash.com/photo-1441984904996-e0b6ba687e04'), 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04');
  assert.equal(ogPreviewSrc('https://cdn.example.com/og.png?w=1200&h=630'), 'https://cdn.example.com/og.png?w=1200&h=630');
  assert.equal(ogPreviewSrc('/img/og-hero.webp'), '/img/og-hero.webp');
  assert.equal(ogPreviewSrc('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  // Spoof forms the old raw render accepted straight into the DOM sink.
  assert.equal(ogPreviewSrc('javascript:alert(1)'), '');
  assert.equal(ogPreviewSrc('JaVaScRiPt:alert(1)'), '');
  assert.equal(ogPreviewSrc('  javascript:alert(1)  '), '');
  assert.equal(ogPreviewSrc('vbscript:msgbox(1)'), '');
  assert.equal(ogPreviewSrc('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(ogPreviewSrc('data:image/svg+xml;base64,PHN2Zy8+'), '');
  assert.equal(ogPreviewSrc('//cdn.evil.example/x.png'), '');
  assert.equal(ogPreviewSrc('java\nscript:alert(1)'), '');
  assert.equal(ogPreviewSrc('java\u0000script:alert(1)'), '');
  // Empty / non-string-ish input also yields the fallback sentinel.
  assert.equal(ogPreviewSrc(''), '');
  assert.equal(ogPreviewSrc('not a url at all'), '');
});

// ============================================================================
// BUSINESS INFO (owner directive 09:28Z slice) — settings-UI <-> payload
// ============================================================================

test('buildHoursRowsUi returns the full week in day order, filling configured rows', () => {
  const ui = buildHoursRowsUi(null);
  assert.equal(ui.length, 7);
  assert.ok(ui.every((row) => row.closed && row.open === '' && row.close === ''));
  const filled = buildHoursRowsUi([
    { day: 1, closed: false, open: '09:00', close: '17:00' },
    { day: 0, closed: true },
    { day: 9, closed: false, open: '10:00', close: '18:00' }, // junk dropped
  ]);
  assert.equal(filled[0]!.closed, true);
  assert.deepEqual({ day: filled[1]!.day, closed: filled[1]!.closed, open: filled[1]!.open, close: filled[1]!.close }, {
    day: 1, closed: false, open: '09:00', close: '17:00',
  });
  assert.equal(filled[1]!.day, 1);
  assert.ok(filled.every((row) => row.day >= 0 && row.day <= 6));
});

test('buildBusinessInfoPayload sends nulls when nothing is configured (no fabricated week)', () => {
  const payload = buildBusinessInfoPayload({
    addressText: '   ',
    phone: '',
    hoursRows: buildHoursRowsUi(null),
    socialLinks: {},
  });
  assert.deepEqual(payload, {
    addressText: null,
    phone: null,
    openingHours: null,
    socialLinks: null,
    addressLat: null,
    addressLng: null,
  });
});

test('buildBusinessInfoPayload carries a valid map pin and nulls a lone/out-of-bounds coordinate (migration 2024)', () => {
  const pin = buildBusinessInfoPayload({
    addressText: 'Dhaka',
    phone: '',
    hoursRows: buildHoursRowsUi(null),
    socialLinks: {},
    addressLat: ' 23.810332 ',
    addressLng: '90.412518',
  });
  assert.equal(pin.addressLat, 23.810332);
  assert.equal(pin.addressLng, 90.412518);

  for (const coords of [{ addressLat: '23.81', addressLng: '' }, { addressLat: '', addressLng: '90.41' }]) {
    const lone = buildBusinessInfoPayload({ addressText: '', phone: '', hoursRows: buildHoursRowsUi(null), socialLinks: {}, ...coords });
    assert.equal(lone.addressLat, null, `lone coordinate never becomes a pin: ${JSON.stringify(coords)}`);
    assert.equal(lone.addressLng, null);
  }

  const outOfBounds = buildBusinessInfoPayload({
    addressText: '',
    phone: '',
    hoursRows: buildHoursRowsUi(null),
    socialLinks: {},
    addressLat: '95',
    addressLng: '90',
  });
  assert.equal(outOfBounds.addressLat, null, 'out-of-bounds input never becomes a pin');
  assert.equal(outOfBounds.addressLng, null);
});

test('validateBusinessInfo rejects a lone coordinate and out-of-bounds pins (both-or-neither + WGS-84)', () => {
  const base = {
    addressText: 'Dhaka',
    phone: '+8801712345678',
    hoursRows: buildHoursRowsUi(null),
    socialLinks: { instagram: 'https://instagram.com/a' } as Record<string, string>,
  };
  assert.match(validateBusinessInfo({ ...base, addressLat: '23.81' })!, /BOTH/);
  assert.match(validateBusinessInfo({ ...base, addressLng: '90.41' })!, /BOTH/);
  assert.match(validateBusinessInfo({ ...base, addressLat: '95', addressLng: '90' })!, /-90 and 90/);
  assert.match(validateBusinessInfo({ ...base, addressLat: '23', addressLng: '181' })!, /-180 and 180/);
  assert.match(validateBusinessInfo({ ...base, addressLat: '23.81', addressLng: 'abc' })!, /-180 and 180/);
  assert.equal(validateBusinessInfo({ ...base, addressLat: '23.81', addressLng: '90.41' }), null);
});

test('buildBusinessInfoPayload sends all 7 rows once any day is open, with closed flags', () => {
  const rows = buildHoursRowsUi([{ day: 1, closed: false, open: '09:00', close: '17:00' }]);
  const payload = buildBusinessInfoPayload({ addressText: ' Dhaka ', phone: '+8801712345678', hoursRows: rows, socialLinks: { instagram: 'https://instagram.com/a' } });
  assert.equal(payload.addressText, 'Dhaka');
  assert.equal(payload.phone, '+8801712345678');
  assert.equal(payload.openingHours!.length, 7);
  assert.deepEqual(payload.openingHours![1], { day: 1, closed: false, open: '09:00', close: '17:00' });
  assert.deepEqual(payload.openingHours![0], { day: 0, closed: true });
  assert.deepEqual(payload.socialLinks, [{ platform: 'instagram', url: 'https://instagram.com/a' }]);
});

test('buildBusinessInfoPayload drops empty social fields and clears when all blank', () => {
  const payload = buildBusinessInfoPayload({
    addressText: '',
    phone: '',
    hoursRows: buildHoursRowsUi(null),
    socialLinks: { instagram: '  ', x: 'https://x.com/shop' },
  });
  assert.deepEqual(payload.socialLinks, [{ platform: 'x', url: 'https://x.com/shop' }]);
  const empty = buildBusinessInfoPayload({ addressText: '', phone: '', hoursRows: buildHoursRowsUi(null), socialLinks: { x: '   ' } });
  assert.equal(empty.socialLinks, null);
});

test('validateBusinessInfo mirrors UpdateStoreSchema and reports the first violation', () => {
  const clean = {
    addressText: 'Dhaka',
    phone: '+8801712345678',
    hoursRows: buildHoursRowsUi([{ day: 1, closed: false, open: '09:00', close: '17:00' }]),
    socialLinks: { instagram: 'https://instagram.com/a' } as Record<string, string>,
  };
  assert.equal(validateBusinessInfo(clean), null);
  assert.match(validateBusinessInfo({ ...clean, phone: '01712345' })!, /E\.164/);
  assert.match(validateBusinessInfo({ ...clean, addressText: 'x'.repeat(281) })!, /280/);
  const badTime = buildHoursRowsUi([{ day: 2, closed: false, open: '9am', close: '17:00' }]);
  assert.match(validateBusinessInfo({ ...clean, hoursRows: badTime })!, /Tuesday/);
  const overnight = buildHoursRowsUi([{ day: 2, closed: false, open: '18:00', close: '09:00' }]);
  assert.match(validateBusinessInfo({ ...clean, hoursRows: overnight })!, /after open/);
  assert.match(validateBusinessInfo({ ...clean, socialLinks: { x: 'http://x.com/a' } })!, /https/);
});
