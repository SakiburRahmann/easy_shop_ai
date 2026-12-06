import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst, type ChatConversationDTO, type ChatMessageDTO } from '@easyshop/shared';
import {
  buildNewsletterLeadPayload,
  getCardHoverClass,
  mergeStoreChatTurn,
  buildStorefrontMobileNavItems,
  resolveStoreAiMeta,
  resolveStorefrontNavAction,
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
