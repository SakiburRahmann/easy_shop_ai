import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatConversationDTO, ChatMessageDTO } from '@easyshop/shared';
import {
  buildNewsletterLeadPayload,
  getCardHoverClass,
  mergeStoreChatTurn,
  resolveStoreAiMeta,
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
