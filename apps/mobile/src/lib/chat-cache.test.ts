import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessageDTO } from '@easyshop/shared';
import {
  buildStoreChatCacheKey,
  legacyStoreChatCacheKey,
  parseStoreChatCache,
  pickCacheableMessages,
  serializeStoreChatCache,
  CHAT_CACHE_MESSAGE_LIMIT,
} from './chat-cache.js';

function msg(id: string, content = `content-${id}`): ChatMessageDTO {
  return {
    id,
    conversationId: 'c1',
    senderId: null,
    senderRole: 'customer',
    content,
    metadata: {},
    createdAt: '2026-12-10T10:00:00Z',
  };
}

test('cache keys are scoped per identity and per store (audit D1)', () => {
  const guest = buildStoreChatCacheKey('store-1', { userId: null });
  const userA = buildStoreChatCacheKey('store-1', { userId: 'aaa' });
  const userB = buildStoreChatCacheKey('store-1', { userId: 'bbb' });
  const userAOtherStore = buildStoreChatCacheKey('store-2', { userId: 'aaa' });

  assert.equal(guest, 'esai_chat_store-1_g');
  assert.equal(userA, 'esai_chat_store-1_u_aaa');
  assert.equal(userB, 'esai_chat_store-1_u_bbb');
  assert.notEqual(userA, guest, 'signed-in cache must not share the guest namespace');
  assert.notEqual(userA, userB, 'two users must never share a cache key');
  assert.notEqual(userA, userAOtherStore, 'per-store scoping must be preserved');
  assert.equal(
    buildStoreChatCacheKey('store-1', { userId: '' }),
    'esai_chat_store-1_g',
    'empty userId falls back to the guest namespace'
  );
});

test('legacy per-store key is distinct from every identity key', () => {
  const legacy = legacyStoreChatCacheKey('store-1');
  assert.equal(legacy, 'esai_chat_store-1');
  assert.notEqual(legacy, buildStoreChatCacheKey('store-1', { userId: null }));
  assert.notEqual(legacy, buildStoreChatCacheKey('store-1', { userId: 'aaa' }));
});

test('serialize/parse round-trips the conversation id and messages', () => {
  const raw = serializeStoreChatCache('conv-1', [msg('m1', 'hi'), msg('m2', 'hello')]);
  const parsed = parseStoreChatCache(raw);
  assert.ok(parsed);
  assert.equal(parsed.conversationId, 'conv-1');
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[0]?.id, 'm1');
  assert.equal(parsed.messages[1]?.content, 'hello');
});

test('parse returns null for absent or corrupt input', () => {
  assert.equal(parseStoreChatCache(null), null);
  assert.equal(parseStoreChatCache(''), null);
  assert.equal(parseStoreChatCache('not json {'), null);
  assert.equal(parseStoreChatCache('42'), null);
  assert.equal(parseStoreChatCache('{"messages":"nope"}'), null);
});

test('parse tolerates a legacy record without conversationId and drops malformed messages', () => {
  // The pre-D1 record shape: { messages: [...] } — readable, conversationId null.
  const legacyShape = JSON.stringify({ messages: [msg('m1', 'old')] });
  const parsed = parseStoreChatCache(legacyShape);
  assert.ok(parsed);
  assert.equal(parsed.conversationId, null);
  assert.equal(parsed.messages.length, 1);
  assert.equal(parsed.messages[0]?.id, 'm1');

  const mixed = JSON.stringify({
    conversationId: 'c1',
    messages: [msg('ok', 'fine'), { id: 7, content: 'no id string' }, 'garbage'],
  });
  const parsedMixed = parseStoreChatCache(mixed);
  assert.ok(parsedMixed);
  assert.equal(parsedMixed.conversationId, 'c1');
  assert.equal(parsedMixed.messages.length, 1);
  assert.equal(parsedMixed.messages[0]?.id, 'ok');
});

test('cacheable messages are clamped to the cap, keeping the newest tail', () => {
  const many = Array.from({ length: CHAT_CACHE_MESSAGE_LIMIT + 30 }, (_, i) =>
    msg(`m${i}`, `c${i}`)
  );
  const picked = pickCacheableMessages(many);
  assert.equal(picked.length, CHAT_CACHE_MESSAGE_LIMIT);
  assert.equal(
    picked[0]?.id,
    'm30',
    'the newest CHAT_CACHE_MESSAGE_LIMIT messages must survive'
  );
  assert.equal(picked[picked.length - 1]?.id, `m${CHAT_CACHE_MESSAGE_LIMIT + 29}`);
});

test('serialize never stores a non-string conversation id', () => {
  const raw = serializeStoreChatCache(undefined as unknown as string, []);
  const parsed = parseStoreChatCache(raw);
  assert.ok(parsed);
  assert.equal(parsed.conversationId, null);
  assert.equal(parsed.messages.length, 0);
});
