import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst, type ChatConversationDTO, type ChatMessageDTO } from '@easyshop/shared';
import {
  buildNewsletterLeadPayload,
  getCardHoverClass,
  mergeStoreChatTurn,
  buildStorefrontMobileNavItems,
  resolveStoreAiMeta,
  buildStorefrontAddToCartPlan,
  resolveStorefrontNavAction,
  sanitizeStorefrontImageUrl,
  extractStorefrontFaqItems,
  isStoreChatLauncherVisible,
  withStoreBlogNavItem,
} from './storefront-helpers';

const baseConversation: ChatConversationDTO = {
  id: 'conv-1',
  storeId: 'store-1',
  customerId: 'user-1',
  storeName: 'Atelier Kuro',
  storeSlug: 'atelier-kuro',
  mode: 'ai',
  escalatedReason: null,
  unreadBySeller: 0,
  unreadByCustomer: 0,
  lastMessageAt: '2026-12-06T00:00:00.000Z',
};

test('mergeStoreChatTurn handles { userMessage, assistantMessage } contract without crashing', () => {
  const existing: ChatMessageDTO[] = [
    {
      id: 'm-0',
      conversationId: 'conv-1',
      senderId: null,
      senderRole: 'store_ai',
      content: 'Welcome!',
      metadata: {},
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ];
  const userMsg: ChatMessageDTO = {
    id: 'm-1',
    conversationId: 'conv-1',
    senderId: 'user-1',
    senderRole: 'customer',
    content: 'Is size M in stock?',
    metadata: {},
    createdAt: '2026-12-06T00:01:00.000Z',
  };
  const aiMsg: ChatMessageDTO = {
    id: 'm-2',
    conversationId: 'conv-1',
    senderId: null,
    senderRole: 'store_ai',
    content: 'Yes, 4 left in stock.',
    metadata: {},
    createdAt: '2026-12-06T00:01:02.000Z',
  };

  const merged = mergeStoreChatTurn(existing, {
    conversation: baseConversation,
    userMessage: userMsg,
    assistantMessage: aiMsg,
  });

  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((m) => m.id),
    ['m-0', 'm-1', 'm-2']
  );

  // Deduplicates on re-merge
  const reMerged = mergeStoreChatTurn(merged, {
    conversation: baseConversation,
    userMessage: userMsg,
    assistantMessage: null,
  });
  assert.equal(reMerged.length, 3);
});

test('resolveStoreAiMeta prefers aiChat from GET /stores/:slug and falls back cleanly', () => {
  const fromApi = resolveStoreAiMeta({
    store: { name: 'SonicLabs Audio' },
    aiChat: { enabled: true, personaName: 'Acoustic Specialist' },
  });
  assert.equal(fromApi.personaName, 'Acoustic Specialist');
  assert.equal(fromApi.enabled, true);

  const fallback = resolveStoreAiMeta({ store: { name: 'Nordic Hearth' } });
  assert.equal(fallback.personaName, 'Nordic Hearth Concierge');
});

test('getCardHoverClass respects reduced motion and animationPreset none', () => {
  assert.equal(getCardHoverClass('lift', true, 'editorial'), '');
  assert.equal(getCardHoverClass('scale', false, 'none'), '');
  assert.ok(getCardHoverClass('lift', false, 'editorial').includes('hover:-translate-y-1'));
  assert.ok(getCardHoverClass('glow', false, 'playful').includes('hover:shadow-lg'));
});

test('buildNewsletterLeadPayload normalizes email and preserves activePageSlug', () => {
  const payload = buildNewsletterLeadPayload('  VIP@Example.COM ', 'about');
  assert.equal(payload.email, 'vip@example.com');
  assert.equal(payload.sourcePage, 'about');
  assert.equal(payload.subject, 'Newsletter Signup');
});
test('buildStorefrontMobileNavItems merges header nav items and extra pages without duplicates', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Kuro' });
  // Simulate live storefront AST where pages only has Home while header.navItems has Home, Catalog, About, Contact
  ast.header.navItems = [
    { id: 'nav-home', label: 'Home', href: '#home' },
    { id: 'nav-cat', label: 'Catalog', href: '#catalog' },
    { id: 'nav-about', label: 'About', href: '#about' },
    { id: 'nav-contact', label: 'Contact', href: '#contact' },
  ];
  ast.pages = [
    ast.pages[0]!,
    {
      ...ast.pages[0]!,
      slug: 'lookbook',
      title: 'Lookbook',
    },
  ];

  const items = buildStorefrontMobileNavItems(ast);
  assert.deepEqual(
    items.map((i) => i.label),
    ['Home', 'Catalog', 'About', 'Contact', 'Lookbook']
  );
  assert.equal(items[0]?.pageSlug, 'home');
  assert.equal(items[1]?.pageSlug, undefined);
  assert.equal(items[4]?.pageSlug, 'lookbook');
});

test('resolveStorefrontNavAction routes hashes, pages, internal paths, external URLs, and blocks unsafe schemes', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Kuro' });
  ast.pages.push({
    ...ast.pages[0]!,
    slug: 'about',
    title: 'About',
  });

  assert.deepEqual(resolveStorefrontNavAction('#about', ast.pages), {
    type: 'page',
    slug: 'about',
  });
  assert.deepEqual(resolveStorefrontNavAction('about', ast.pages), {
    type: 'page',
    slug: 'about',
  });
  assert.deepEqual(resolveStorefrontNavAction('#featured-products', ast.pages), {
    type: 'scroll',
    sectionId: 'featured-products',
  });
  assert.deepEqual(resolveStorefrontNavAction('/cart', ast.pages), {
    type: 'internal_route',
    href: '/cart',
  });
  assert.deepEqual(resolveStorefrontNavAction('https://example.com/lookbook', ast.pages), {
    type: 'external_url',
    href: 'https://example.com/lookbook',
  });
  assert.deepEqual(resolveStorefrontNavAction('javascript:alert(1)', ast.pages), {
    type: 'noop',
  });
});

test('buildStorefrontAddToCartPlan selects available variant/slot and redirects when selection or stock is missing', () => {
  const base = {
    id: 'p1',
    storeId: 's1',
    slug: 'item-1',
    title: 'Item 1',
    subtitle: '',
    description: '',
    categoryId: 'electronics-tech',
    subcategoryId: 'audio-headphones',
    brand: 'Acme',
    tags: [],
    fulfillmentType: 'physical' as const,
    priceCents: 2500,
    compareAtPriceCents: null,
    sku: 'SKU-1',
    stockQty: 5,
    trackInventory: true,
    images: [],
    specs: {},
    wholesaleTiers: [],
    serviceDurationMins: null,
    serviceSlots: [],
    digitalAssetInfo: null,
    status: 'active' as const,
    isFeatured: false,
    ratingAvg: 4.5,
    ratingCount: 2,
    salesCount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  assert.deepEqual(buildStorefrontAddToCartPlan(base), {
    kind: 'add',
    productId: 'p1',
    variantId: null,
    serviceSlot: null,
  });

  assert.deepEqual(
    buildStorefrontAddToCartPlan({
      ...base,
      variants: [
        { id: 'v1', productId: 'p1', title: 'Red', sku: 'R', priceCents: 2500, stockQty: 0, options: {}, imageUrl: null, isDefault: true },
        { id: 'v2', productId: 'p1', title: 'Blue', sku: 'B', priceCents: 2700, stockQty: 3, options: {}, imageUrl: null, isDefault: false },
      ],
    }),
    { kind: 'add', productId: 'p1', variantId: 'v2', serviceSlot: null }
  );

  assert.deepEqual(
    buildStorefrontAddToCartPlan({
      ...base,
      fulfillmentType: 'service',
      trackInventory: false,
      stockQty: 0,
      serviceSlots: [
        { date: '2026-12-10', startTime: '09:00', endTime: '10:00', available: false },
        { date: '2026-12-10', startTime: '11:00', endTime: '12:00', available: true },
      ],
    }),
    {
      kind: 'add',
      productId: 'p1',
      variantId: null,
      serviceSlot: { date: '2026-12-10', startTime: '11:00', endTime: '12:00', available: true },
    }
  );

  assert.deepEqual(
    buildStorefrontAddToCartPlan({
      ...base,
      fulfillmentType: 'service',
      trackInventory: false,
      stockQty: 0,
      serviceSlots: [{ date: '2026-12-10', startTime: '09:00', endTime: '10:00', available: false }],
    }),
    { kind: 'redirect', href: '/product/item-1', reason: 'select_slot' }
  );
});

test('resolveStorefrontNavAction blocks protocol-relative URLs and control characters', () => {
  const pages = [{ slug: 'home', title: 'Home', seo: { title: '', description: '' }, sections: [] }];
  assert.deepEqual(resolveStorefrontNavAction('//evil.example/phish', pages), { type: 'noop' });
  assert.deepEqual(resolveStorefrontNavAction('/\\evil.example/phish', pages), { type: 'noop' });
  assert.deepEqual(resolveStorefrontNavAction('/shop\r\nSet-Cookie: bad=1', pages), { type: 'noop' });
  assert.deepEqual(resolveStorefrontNavAction('/stores', pages), { type: 'internal_route', href: '/stores' });
});


test('sanitizeStorefrontImageUrl permits safe https/http/path/raster-data URLs and blocks XSS vectors', () => {
  assert.equal(sanitizeStorefrontImageUrl('https://images.unsplash.com/photo-1.jpg'), 'https://images.unsplash.com/photo-1.jpg');
  assert.equal(sanitizeStorefrontImageUrl('/assets/hero.jpg'), '/assets/hero.jpg');
  assert.equal(sanitizeStorefrontImageUrl('data:image/png;base64,iVBORw0KGgo=' ), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeStorefrontImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeStorefrontImageUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(sanitizeStorefrontImageUrl('//evil.example/a.png'), null);
  assert.equal(sanitizeStorefrontImageUrl('   '), null);
});

test('extractStorefrontFaqItems extracts visible FAQ Q&A pairs for active page', () => {
  const ast = createDefaultAst({ storeName: 'Nordic Hearth' });
  const faqs = extractStorefrontFaqItems(ast, 'faq');
  assert.ok(faqs.length >= 2);
  assert.ok(faqs[0]!.question.length > 0 && faqs[0]!.answer.length > 0);
  assert.deepEqual(extractStorefrontFaqItems(ast, 'home'), []);
});

test('isStoreChatLauncherVisible gates the single storefront chat FAB (owner directive 2026-12-20 15:26Z)', () => {
  // Enabled AI + showChat toggle on + panel closed -> the one bottom-right icon.
  assert.equal(isStoreChatLauncherVisible({ aiEnabled: true, showChat: true, chatOpen: false }), true);
  // Panel open -> launcher hides (the open panel replaces it).
  assert.equal(isStoreChatLauncherVisible({ aiEnabled: true, showChat: true, chatOpen: true }), false);
  // Seller disabled the chat affordance in the editor ("Show Store AI Button").
  assert.equal(isStoreChatLauncherVisible({ aiEnabled: true, showChat: false, chatOpen: false }), false);
  // Store AI not configured -> honest absence, no affordance is fabricated.
  assert.equal(isStoreChatLauncherVisible({ aiEnabled: false, showChat: true, chatOpen: false }), false);
});

test('resolveStorefrontNavAction routes the system blog word to the blog page (migration 2026)', () => {
  assert.deepEqual(resolveStorefrontNavAction('blog', []), { type: 'page', slug: 'blog' });
  // A seller-defined AST page named blog keeps winning over the system page.
  const pages = [{ slug: 'blog', title: 'Journal', seo: { title: '', description: '' }, sections: [] }];
  assert.deepEqual(resolveStorefrontNavAction('blog', pages), { type: 'page', slug: 'blog' });
});

test('withStoreBlogNavItem injects exactly one Blog link only when content exists and none is linked', () => {
  const nav = [
    { id: 'nav-home', label: 'Home', href: '#home' },
    { id: 'nav-about', label: 'About', href: '#about' },
  ];
  const noBlog = withStoreBlogNavItem(nav, [], false);
  assert.equal(noBlog.length, 2, 'no posts = no Blog link (honesty rule)');

  const injected = withStoreBlogNavItem(nav, [], true);
  assert.equal(injected.length, 3);
  assert.deepEqual(injected[2], { id: 'nav-blog', label: 'Blog', href: 'blog' });

  // A seller nav item already leading to the blog suppresses the injection.
  const sellerLinked = withStoreBlogNavItem(
    [...nav, { id: 'nav-journal', label: 'Journal', href: 'blog' }],
    [],
    true
  );
  assert.equal(sellerLinked.length, 3, 'no duplicate Blog entries');

  // Idempotent: injecting twice must not stack a second Blog entry.
  const twice = withStoreBlogNavItem(withStoreBlogNavItem(nav, [], true), [], true);
  assert.equal(twice.length, 3);
});

test('buildStorefrontMobileNavItems honors the blog-injected nav override', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Kuro' });
  const navItems = withStoreBlogNavItem(ast.header.navItems, ast.pages, true);
  const items = buildStorefrontMobileNavItems(ast, navItems);
  const blogEntry = items.find((i) => i.label === 'Blog');
  assert.ok(blogEntry, 'mobile nav shows the Blog entry');
  assert.equal(blogEntry?.pageSlug, 'blog');
});
