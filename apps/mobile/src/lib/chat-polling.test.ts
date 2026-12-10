import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEGRADED_POLL_MS,
  GUEST_POLL_MS,
  isRealtimeDegraded,
  isRealtimeLive,
  resolveChatPollIntervalMs,
} from './chat-polling.js';

test('polling is fully suspended while a signed-in channel is live (audit D4)', () => {
  assert.equal(
    resolveChatPollIntervalMs({ signedIn: true, realtimeSubscribed: true }),
    0,
    '0 = no interval is created — realtime is the transport, polling was pure battery waste'
  );
});

test('signed-in degraded channel backs off to 15s (was unconditional 5s forever)', () => {
  assert.equal(
    resolveChatPollIntervalMs({ signedIn: true, realtimeSubscribed: false }),
    DEGRADED_POLL_MS
  );
  assert.equal(DEGRADED_POLL_MS, 15000);
  assert.ok(DEGRADED_POLL_MS > GUEST_POLL_MS, 'degraded backoff must be slower than guest poll');
});

test('guests keep the 5s poll — realtime requires auth for them (audit §4 note)', () => {
  assert.equal(
    resolveChatPollIntervalMs({ signedIn: false, realtimeSubscribed: false }),
    GUEST_POLL_MS
  );
  assert.equal(GUEST_POLL_MS, 5000);
  // even if a guest state somehow claimed subscription, no auth = no realtime:
  assert.equal(
    resolveChatPollIntervalMs({ signedIn: false, realtimeSubscribed: true }),
    GUEST_POLL_MS,
    'guest must never enter the suspended state — there is no channel to trust'
  );
});

test('status classification: live vs degraded covers all supabase channel statuses', () => {
  assert.ok(isRealtimeLive('SUBSCRIBED'));
  assert.equal(isRealtimeLive('CHANNEL_ERROR'), false);
  assert.equal(isRealtimeLive('TIMED_OUT'), false);
  assert.equal(isRealtimeLive('CLOSED'), false);

  for (const bad of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']) {
    assert.ok(isRealtimeDegraded(bad), `${bad} must count as degraded`);
    assert.equal(isRealtimeDegraded('SUBSCRIBED'), false);
  }
  // unknown future status: neither live nor degraded — poll keeps current mode,
  // no state flip on noise
  assert.equal(isRealtimeLive('JOINED_STANDBY'), false);
  assert.equal(isRealtimeDegraded('JOINED_STANDBY'), false);
});
