import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSellerChatsFilter,
  buildSellerTranscriptFilter,
  sellerChatsChannelName,
  sellerTranscriptChannelName,
} from './seller-chat-realtime.js';
import { formatTimeAgo } from './time-ago.js';

test('seller chats filter targets the store and nothing else', () => {
  const filter = buildSellerChatsFilter('store-42');
  assert.equal(filter, 'store_id=eq.store-42');
  assert.ok(filter.startsWith('store_id=eq.'), 'must scope to one store');
});

test('seller transcript filter targets exactly one conversation', () => {
  const filter = buildSellerTranscriptFilter('conv-7');
  assert.equal(filter, 'conversation_id=eq.conv-7');
});

test('channel names are unique per store / per conversation and stable', () => {
  assert.equal(sellerChatsChannelName('a'), 'seller-chats-a');
  assert.equal(sellerTranscriptChannelName('b'), 'seller-conv-b');
  assert.notEqual(sellerChatsChannelName('a'), sellerTranscriptChannelName('a'));
  assert.notEqual(sellerChatsChannelName('a'), sellerChatsChannelName('b'));
});

test('formatTimeAgo buckets correctly (fixed clock)', () => {
  const now = () => new Date('2026-12-11T10:00:00.000Z');
  assert.equal(formatTimeAgo('2026-12-11T09:59:30.000Z', now), 'just now');
  assert.equal(formatTimeAgo('2026-12-11T09:31:00.000Z', now), '29m ago');
  assert.equal(formatTimeAgo('2026-12-11T07:00:00.000Z', now), '3h ago');
  assert.equal(formatTimeAgo('2026-12-08T10:00:00.000Z', now), '3d ago');
  assert.equal(formatTimeAgo('2026-11-28T10:00:00.000Z', now), '28 Nov');
  // future timestamps must never render as negative buckets
  assert.equal(formatTimeAgo('2026-12-11T10:00:01.000Z', now), 'just now');
});

test('formatTimeAgo tolerates garbage input with an empty string, not a crash', () => {
  assert.equal(formatTimeAgo('', () => new Date()), '');
  assert.equal(formatTimeAgo('not-a-date', () => new Date()), '');
});
