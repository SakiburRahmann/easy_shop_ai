import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessageDTO } from '@easyshop/shared';
import {
  buildQuickDateChoices,
  formatChatRoleLabel,
  getStoreChatStarterPrompts,
  mergeConversationMessages,
  QUICK_TIME_CHOICES,
} from './chat-and-booking-helpers';

test('mergeConversationMessages deduplicates by id and sorts chronologically', () => {
  const m1: ChatMessageDTO = {
    id: 'm1',
    conversationId: 'c1',
    senderId: 'u1',
    senderRole: 'customer',
    content: 'First',
    metadata: {},
    createdAt: '2026-12-09T10:00:00Z',
  };
  const m2: ChatMessageDTO = {
    id: 'm2',
    conversationId: 'c1',
    senderId: null,
    senderRole: 'store_ai',
    content: 'Second updated',
    metadata: {},
    createdAt: '2026-12-09T10:01:00Z',
  };
  const m2Old: ChatMessageDTO = { ...m2, content: 'Second stale' };

  const merged = mergeConversationMessages([m2Old], [m2, null, undefined, m1]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.id, 'm1');
  assert.equal(merged[1]?.content, 'Second updated');
});

test('getStoreChatStarterPrompts & formatChatRoleLabel produce clear readable copy', () => {
  const prompts = getStoreChatStarterPrompts('Atelier Kuro');
  assert.equal(prompts.length, 3);
  assert.ok(prompts[0]?.includes('Atelier Kuro'));

  assert.equal(formatChatRoleLabel('customer', 'Atelier Kuro', 'Aria'), 'You');
  assert.equal(formatChatRoleLabel('seller', 'Atelier Kuro', 'Aria'), 'Atelier Kuro Owner');
  assert.equal(formatChatRoleLabel('store_ai', 'Atelier Kuro', 'Aria'), 'Aria');
  assert.equal(formatChatRoleLabel('system', 'Atelier Kuro', 'Aria'), 'System');
});

test('buildQuickDateChoices & QUICK_TIME_CHOICES generate valid ISO dates and HH:MM slots', () => {
  const base = new Date(2026, 11, 9); // Dec 9, 2026
  const dates = buildQuickDateChoices(4, base);
  assert.equal(dates.length, 4);
  assert.deepEqual(dates[0], { label: 'Today', isoDate: '2026-12-09' });
  assert.deepEqual(dates[1], { label: 'Tomorrow', isoDate: '2026-12-10' });
  assert.equal(dates[2]?.isoDate, '2026-12-11');
  assert.equal(dates[3]?.isoDate, '2026-12-12');
  assert.ok(QUICK_TIME_CHOICES.every((t) => /^\d{2}:\d{2}$/.test(t.value)));
});
