import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMessengerDeepLink,
  buildStoreContactLinks,
  buildWhatsAppDeepLink,
} from './store-contact-links';

test('buildWhatsAppDeepLink returns null for unset, empty or malformed channels', () => {
  assert.equal(buildWhatsAppDeepLink(null, 'Boutique'), null);
  assert.equal(buildWhatsAppDeepLink(undefined, 'Boutique'), null);
  assert.equal(buildWhatsAppDeepLink('', 'Boutique'), null);
  assert.equal(buildWhatsAppDeepLink('   ', 'Boutique'), null);
  // No leading + (wa.me requires E.164 with country code).
  assert.equal(buildWhatsAppDeepLink('8801712345678', 'Boutique'), null);
  // Country code cannot start with 0.
  assert.equal(buildWhatsAppDeepLink('+081712345678', 'Boutique'), null);
  // Too few digits after + and country code.
  assert.equal(buildWhatsAppDeepLink('+123456', 'Boutique'), null);
  // Punctuation/space forms are rejected — the schema stores strict E.164 only.
  assert.equal(buildWhatsAppDeepLink('+88 017 1234 5678', 'Boutique'), null);
});

test('buildWhatsAppDeepLink builds a wa.me link with digits-only number and encoded store greeting', () => {
  const link = buildWhatsAppDeepLink('+8801712345678', 'Aroma & Craft');
  assert.ok(link);
  assert.ok(link.startsWith('https://wa.me/8801712345678?text='), link);
  const text = decodeURIComponent(link.split('?text=')[1] as string);
  assert.equal(text, 'Hi Aroma & Craft! I have a question about your store.');
});

test('buildWhatsAppDeepLink falls back to a generic greeting when the store name is blank', () => {
  const link = buildWhatsAppDeepLink('+15551234567', '   ');
  assert.ok(link);
  const text = decodeURIComponent(link.split('?text=')[1] as string);
  assert.equal(text, 'Hi there! I have a question about your store.');
});

test('buildMessengerDeepLink returns null for unset or malformed usernames', () => {
  assert.equal(buildMessengerDeepLink(null), null);
  assert.equal(buildMessengerDeepLink(undefined), null);
  assert.equal(buildMessengerDeepLink(''), null);
  // Too short (m.me handles are 5+ chars).
  assert.equal(buildMessengerDeepLink('ab'), null);
  // Facebook usernames cannot contain spaces, slashes or underscores.
  assert.equal(buildMessengerDeepLink('my shop'), null);
  assert.equal(buildMessengerDeepLink('my/shop'), null);
  assert.equal(buildMessengerDeepLink('my_shop'), null);
});

test('buildMessengerDeepLink builds an m.me link and URL-encodes safe punctuation', () => {
  assert.equal(buildMessengerDeepLink('aroma.craft'), 'https://m.me/aroma.craft');
  assert.equal(buildMessengerDeepLink('Aroma-Craft-99'), 'https://m.me/Aroma-Craft-99');
});

test('buildStoreContactLinks renders nothing when no channel is configured (honest absence)', () => {
  assert.deepEqual(
    buildStoreContactLinks({ name: 'Boutique', whatsappPhone: null, messengerUsername: null }),
    []
  );
  assert.deepEqual(buildStoreContactLinks({ name: 'Boutique' }), []);
});

test('buildStoreContactLinks orders Messenger above WhatsApp and skips invalid entries', () => {
  const both = buildStoreContactLinks({
    name: 'Boutique',
    whatsappPhone: '+8801712345678',
    messengerUsername: 'aroma.craft',
  });
  assert.deepEqual(both.map((l) => l.kind), ['messenger', 'whatsapp']);
  assert.equal(both[1]!.href, 'https://wa.me/8801712345678?text=' + encodeURIComponent('Hi Boutique! I have a question about your store.'));
  // A malformed phone among valid ones must not surface a broken button.
  const mixed = buildStoreContactLinks({
    name: 'Boutique',
    whatsappPhone: 'not-a-phone',
    messengerUsername: 'aroma.craft',
  });
  assert.deepEqual(mixed.map((l) => l.kind), ['messenger']);
});
