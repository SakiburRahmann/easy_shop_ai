import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CONTACT_CHANNELS,
  buildContactClickMetadata,
  type ContactClickDetails,
} from './storefront-analytics';

function source(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), 'utf8');
}

test('buildContactClickMetadata: channel-only taps carry exactly {channel}', () => {
  assert.deepEqual(buildContactClickMetadata({ channel: 'whatsapp' }), { channel: 'whatsapp' });
  assert.deepEqual(buildContactClickMetadata({ channel: 'messenger' }), { channel: 'messenger' });
  assert.deepEqual(buildContactClickMetadata({ channel: 'phone' }), { channel: 'phone' });
  assert.deepEqual(buildContactClickMetadata({ channel: 'maps' }), { channel: 'maps' });
  assert.deepEqual(buildContactClickMetadata({ channel: 'directions' }), { channel: 'directions' });
});

test('buildContactClickMetadata: social taps may carry the platform tag (truncated)', () => {
  assert.deepEqual(
    buildContactClickMetadata({ channel: 'social', platform: 'instagram' }),
    { channel: 'social', platform: 'instagram' },
  );
  const long = 'x'.repeat(40);
  const meta = buildContactClickMetadata({ channel: 'social', platform: long });
  assert.equal(meta?.platform?.length, 24, 'platform tag must be capped at 24 chars');
});

test('buildContactClickMetadata: platform is only ever read for social taps', () => {
  assert.deepEqual(buildContactClickMetadata({ channel: 'whatsapp', platform: 'instagram' }), {
    channel: 'whatsapp',
  });
});

test('buildContactClickMetadata: unknown/absent details are dropped, never repaired', () => {
  assert.equal(buildContactClickMetadata(undefined), undefined);
  // Runtime guard: junk channel must not reach the sink (cast defeats the type on purpose).
  assert.equal(buildContactClickMetadata({ channel: 'chat' } as unknown as ContactClickDetails), undefined);
  // Runtime guard: junk type must not reach the sink.
  assert.equal(buildContactClickMetadata('whatsapp' as unknown as ContactClickDetails), undefined);
});

test('CONTACT_CHANNELS is the closed six-channel set (no chat alias — the FAB keeps chat_start)', () => {
  assert.deepEqual([...CONTACT_CHANNELS].sort(), [
    'directions',
    'maps',
    'messenger',
    'phone',
    'social',
    'whatsapp',
  ]);
});

test('CONTRACT: contact_click is an explicit enum member (never a chat_start reuse)', () => {
  const src = source('storefront-analytics.ts');
  assert.ok(src.includes("'contact_click'"), 'eventType union must name contact_click explicitly');
  assert.ok(
    !CONTACT_CHANNELS.includes('chat_start' as never),
    'the channel set must not alias chat_start — the chat FAB keeps its own event',
  );
});

test('CONTRACT: metadata is shaped BEFORE the sink and the consent gate precedes both', () => {
  const src = source('storefront-analytics.ts');
  const gate = src.indexOf('if (!analyticsAllowed()) return;');
  const shaped = src.indexOf('buildContactClickMetadata(payload.contact)');
  const sink = src.indexOf('apiPost(');
  assert.ok(gate !== -1, 'consent gate must exist');
  assert.ok(shaped !== -1, 'contact metadata must be shaped in-module');
  assert.ok(sink !== -1, 'apiPost sink must exist');
  assert.ok(gate < shaped && shaped < sink, 'order must be gate -> shape -> sink');
});

test('CONTRACT: non-contact events send no metadata key at all (payload shape unchanged)', () => {
  const src = source('storefront-analytics.ts');
  assert.ok(
    src.includes("payload.eventType === 'contact_click' ? buildContactClickMetadata(payload.contact) : undefined"),
    'metadata must be conditional on contact_click',
  );
  assert.ok(src.includes('...(metadata ? { metadata } : {})'), 'undefined metadata must not add a key');
});
