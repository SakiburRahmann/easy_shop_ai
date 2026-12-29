import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractNotificationLink,
  navigateNotificationRoute,
  routeFromNotificationResponse,
  type NavigateLikeRef,
} from './push-route.js';
import { resolveEasProjectId } from './push-config.js';

function responseWithLink(link: unknown): unknown {
  return { notification: { request: { content: { data: { link } } } } };
}

test('resolveEasProjectId prefers app config and falls back to env', () => {
  assert.equal(
    resolveEasProjectId({ eas: { projectId: '  uuid-1  ' } }, 'uuid-2', 'uuid-3'),
    'uuid-1'
  );
  assert.equal(resolveEasProjectId({}, 'uuid-2', 'uuid-3'), 'uuid-2');
  assert.equal(resolveEasProjectId(undefined, null, ' uuid-3 '), 'uuid-3');
  assert.equal(resolveEasProjectId({ eas: {} }, '', '   '), null);
  assert.equal(resolveEasProjectId('not-an-object', undefined, undefined), null);
});

test('extractNotificationLink reads data.link and rejects unsafe payloads', () => {
  assert.equal(extractNotificationLink(responseWithLink('/orders/ord-1')), '/orders/ord-1');
  assert.equal(extractNotificationLink(responseWithLink('   /store/acme  ')), '/store/acme');
  assert.equal(extractNotificationLink(responseWithLink(undefined)), null);
  assert.equal(extractNotificationLink(responseWithLink(42)), null);
  assert.equal(extractNotificationLink(responseWithLink('https://evil.example/phish')), 'https://evil.example/phish');
  // the https link must then be REJECTED by the route parser (external URLs unsafe)
  assert.equal(routeFromNotificationResponse(responseWithLink('https://evil.example/phish')), null);
  assert.equal(extractNotificationLink(null), null);
  assert.equal(extractNotificationLink('string'), null);
});

test('routeFromNotificationResponse maps server links to tab+screen routes', () => {
  assert.deepEqual(routeFromNotificationResponse(responseWithLink('/orders/ord-9')), {
    tab: 'AccountTab',
    screen: 'OrderDetail',
    params: { orderId: 'ord-9' },
  });
  assert.deepEqual(routeFromNotificationResponse(responseWithLink('/store/acme')), {
    tab: 'StoresTab',
    screen: 'Storefront',
    params: { slug: 'acme' },
  });
  assert.equal(routeFromNotificationResponse(responseWithLink('/unknown/path')), null);
});

test('navigateNotificationRoute drives tab first, then screen, and refuses bad input', () => {
  const calls: string[] = [];
  const ref: NavigateLikeRef = {
    navigateTab: (name) => calls.push(`tab:${name}`),
    navigate: (name, params) => calls.push(`screen:${name}:${JSON.stringify(params ?? {})}`),
  };

  assert.equal(
    navigateNotificationRoute(ref, { tab: 'StoresTab', screen: 'Storefront', params: { slug: 'acme' } }),
    true
  );
  assert.deepEqual(calls, ['tab:StoresTab', 'screen:Storefront:{"slug":"acme"}']);

  calls.length = 0;
  assert.equal(navigateNotificationRoute(ref, null), false);
  assert.equal(navigateNotificationRoute(null, { tab: 'CartTab', screen: 'Cart' }), false);
  assert.deepEqual(calls, [], 'no navigation on invalid input');
});
