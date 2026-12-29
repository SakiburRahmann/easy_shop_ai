import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpoPushMessages,
  isExpoPushToken,
  sendPushToUser,
} from './push-notifications.js';

test('isExpoPushToken accepts Expo/Exponent tokens only', () => {
  assert.equal(isExpoPushToken('ExponentPushToken[abc123]'), true);
  assert.equal(isExpoPushToken('ExpoPushToken[abc123]'), true);
  assert.equal(isExpoPushToken('  ExponentPushToken[abc123]  '), true);
  assert.equal(isExpoPushToken('fcm-raw-token'), false);
  assert.equal(isExpoPushToken('ExponentPushToken[]'), false);
  assert.equal(isExpoPushToken(null), false);
});

test('buildExpoPushMessages drops invalid tokens and carries title/body/link', () => {
  const messages = buildExpoPushMessages(
    ['ExponentPushToken[a]', 'not-a-token', 'ExpoPushToken[b]'],
    { title: 'New message', body: 'hello', link: '/seller?tab=chats' }
  );
  assert.equal(messages.length, 2);
  assert.deepEqual(messages[0], {
    to: 'ExponentPushToken[a]',
    title: 'New message',
    body: 'hello',
    sound: 'default',
    channelId: 'default',
    data: { link: '/seller?tab=chats' },
  });
  assert.equal(messages[1]?.to, 'ExpoPushToken[b]');
});

test('sendPushToUser posts to Expo only when the user has a valid token', async (t) => {
  const sent: Array<{ url: string; body: unknown }> = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (input: unknown, init?: { body?: string }) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body ?? '[]')) });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
  );

  const adminWithToken = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [{ expo_push_token: 'ExponentPushToken[x]' }] }),
      }),
    }),
  };
  const count = await sendPushToUser(adminWithToken as never, {
    userId: 'u1',
    title: 'Human chat requested',
    body: 'hello',
    link: '/seller?tab=chats&storeId=s1&conversationId=c1',
  });
  assert.equal(count, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.url, 'https://exp.host/--/api/v2/push/send');

  const adminWithoutToken = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [{ expo_push_token: 'raw-fcm-token' }] }),
      }),
    }),
  };
  const none = await sendPushToUser(adminWithoutToken as never, {
    userId: 'u1',
    title: 't',
    body: 'b',
  });
  assert.equal(none, 0);
  assert.equal(sent.length, 1, 'no Expo request for invalid tokens');
});
