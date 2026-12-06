import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStoreEventPayload,
  trackStoreEvent,
  type StoreEventPayload,
} from './analytics.js';

const STORE_ID = '11111111-1111-4111-8111-111111111101';
const PRODUCT_ID = '22222222-2222-4222-8222-222222222202';

test('buildStoreEventPayload satisfies the server TrackEventSchema contract', () => {
  const payload = buildStoreEventPayload(
    { storeId: STORE_ID, eventType: 'page_view', path: '/store/acme', metadata: { slug: 'acme' } },
    'guest_1234567890abcdef'
  );
  assert.ok(payload, 'valid storeId must build a payload');
  assert.equal(payload!.storeId, STORE_ID);
  assert.equal(payload!.sessionId, 'guest_1234567890abcdef');
  assert.equal(payload!.eventType, 'page_view');
  assert.equal(payload!.path, '/store/acme');
  assert.deepEqual(payload!.metadata, { slug: 'acme' });
  assert.ok(!('productId' in payload!), 'productId omitted when not provided');
});

test('buildStoreEventPayload returns null instead of guaranteeing a 400', () => {
  assert.equal(buildStoreEventPayload({ storeId: 'not-a-uuid', eventType: 'page_view' }, 'session-1'), null);
  assert.equal(
    buildStoreEventPayload({ storeId: STORE_ID, eventType: 'page_view', productId: 'bad-id' }, 'session-1'),
    null
  );
});

test('buildStoreEventPayload caps sessionId and path to server limits', () => {
  const payload = buildStoreEventPayload(
    { storeId: STORE_ID, eventType: 'product_view', path: 'x'.repeat(400) },
    's'.repeat(500)
  ) as StoreEventPayload;
  assert.ok(payload!.sessionId.length <= 120);
  assert.ok(payload!.path.length <= 240);
  assert.equal(payload!.productId, undefined);
});

test('buildStoreEventPayload defaults path and metadata like the server does', () => {
  const payload = buildStoreEventPayload({ storeId: STORE_ID, eventType: 'chat_start' }, 'session-1') as StoreEventPayload;
  assert.equal(payload.path, '/');
  assert.deepEqual(payload.metadata, {});
});

test('trackStoreEvent posts the built payload with the guest session id', async () => {
  const posted: Array<{ path: string; body: Record<string, unknown> }> = [];
  const capturePoster = (async (path: string, body: unknown) => {
    posted.push({ path, body: body as Record<string, unknown> });
  }) as unknown as Parameters<typeof trackStoreEvent>[1];
  await trackStoreEvent(
    { storeId: STORE_ID, eventType: 'checkout_start', productId: PRODUCT_ID, path: '/checkout' },
    capturePoster,
    async () => 'guest_1234567890abcdef'
  );
  assert.equal(posted.length, 1);
  const first = posted[0];
  assert.ok(first, 'one event must be captured');
  assert.equal(first.path, '/analytics/track');
  assert.equal(first.body.eventType, 'checkout_start');
  assert.equal(first.body.productId, PRODUCT_ID);
  assert.equal(first.body.sessionId, 'guest_1234567890abcdef');
});

test('trackStoreEvent never throws — analytics cannot break the journey', async () => {
  await trackStoreEvent(
    { storeId: STORE_ID, eventType: 'page_view' },
    async () => {
      throw new Error('network down');
    }
  );
  await trackStoreEvent(
    { storeId: STORE_ID, eventType: 'page_view' },
    async () => {
      throw new Error('poster exploded');
    }
  );
  await trackStoreEvent({ storeId: 'nope', eventType: 'page_view' }, async () => {
    throw new Error('never reached');
  });
  assert.ok(true, 'all invocations resolved without throwing');
});
