import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_REALTIME_FLAGS,
  nextRealtimeFlags,
  resolveSellerChatsPollMs,
  resolveSellerTranscriptPollMs,
  shouldCatchUp,
} from './seller-chat-polling.js';
import { DEGRADED_POLL_MS } from './chat-polling.js';

test('initial flags poll as a fallback but show no degraded banner (D4 parity)', () => {
  assert.equal(INITIAL_REALTIME_FLAGS.live, false, 'not live before the first status callback');
  assert.equal(INITIAL_REALTIME_FLAGS.degraded, false, 'connecting is not alarming');
  assert.equal(resolveSellerChatsPollMs(INITIAL_REALTIME_FLAGS), DEGRADED_POLL_MS);
});

test('SUBSCRIBED flips live on and degraded off', () => {
  const flags = nextRealtimeFlags(INITIAL_REALTIME_FLAGS, 'SUBSCRIBED');
  assert.deepEqual(flags, { live: true, degraded: false });
  assert.equal(resolveSellerChatsPollMs(flags), 0, 'live channel = polling suspended');
});

test('every terminal bad status flips degraded on and live off', () => {
  for (const bad of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'] as const) {
    const fromLive = nextRealtimeFlags({ live: true, degraded: false }, bad);
    assert.deepEqual(fromLive, { live: false, degraded: true }, `${bad} must kill the live flag`);
    const fromInitial = nextRealtimeFlags(INITIAL_REALTIME_FLAGS, bad);
    assert.deepEqual(fromInitial, { live: false, degraded: true }, `${bad} must raise the banner`);
  }
});

test('transient CONNECTING keeps previous flags — no banner flicker mid-rejoin', () => {
  const degraded = { live: false, degraded: true };
  assert.deepEqual(nextRealtimeFlags(degraded, 'CONNECTING'), degraded);
  const live = { live: true, degraded: false };
  assert.deepEqual(nextRealtimeFlags(live, 'CONNECTING'), live);
  // unknown statuses are treated as transient too — never guessed as healthy
  assert.deepEqual(nextRealtimeFlags(degraded, 'SOMETHING_NEW'), degraded);
});

test('catch-up fires only on the FIRST live transition after a dark period', () => {
  const dark = { live: false, degraded: true };
  assert.equal(shouldCatchUp(dark, 'SUBSCRIBED'), true, 'dark -> SUBSCRIBED must catch up');
  assert.equal(shouldCatchUp(INITIAL_REALTIME_FLAGS, 'SUBSCRIBED'), true, 'first subscribe counts');
  const live = { live: true, degraded: false };
  assert.equal(shouldCatchUp(live, 'SUBSCRIBED'), false, 'already live = no duplicate refetch');
  assert.equal(shouldCatchUp(dark, 'CONNECTING'), false, 'reconnect attempt alone is not live');
  assert.equal(shouldCatchUp(dark, 'CHANNEL_ERROR'), false, 'still dark = nothing to catch up');
});

test('chats poll: 0 while live, shared 15s backoff otherwise (never the old 5s)', () => {
  assert.equal(resolveSellerChatsPollMs({ live: true, degraded: false }), 0);
  assert.equal(resolveSellerChatsPollMs({ live: false, degraded: true }), DEGRADED_POLL_MS);
  assert.equal(DEGRADED_POLL_MS, 15000, 'stays in lockstep with the customer-side policy');
});

test('transcript poll: 0 with no open conversation; suspended while live; 15s otherwise', () => {
  const closed = { conversationOpen: false, flags: { live: false, degraded: true } };
  assert.equal(resolveSellerTranscriptPollMs(closed), 0, 'no open transcript = nothing to poll');
  const openLive = { conversationOpen: true, flags: { live: true, degraded: false } };
  assert.equal(resolveSellerTranscriptPollMs(openLive), 0, 'live channel = polling suspended');
  const openDark = { conversationOpen: true, flags: { live: false, degraded: true } };
  assert.equal(resolveSellerTranscriptPollMs(openDark), DEGRADED_POLL_MS);
  const openConnecting = { conversationOpen: true, flags: INITIAL_REALTIME_FLAGS };
  assert.equal(resolveSellerTranscriptPollMs(openConnecting), DEGRADED_POLL_MS);
});
