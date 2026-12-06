import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationalReplyFor, hasProductIntent, isSmallTalk, shouldAttachCatalogMatches } from './intent.js';

test('pure greetings are small talk and get a conversational reply (no search)', () => {
  for (const message of ['hi', 'Hi!', 'hello', 'hey there is NOT expected'.replace(' there is NOT expected', ''), 'yo', 'HELLO']) {
    assert.equal(isSmallTalk(message), true, message);
    assert.ok(conversationalReplyFor(message) !== null, message);
  }
});

test('thanks and meta questions are answered conversationally', () => {
  assert.ok(conversationalReplyFor('thanks')!.includes("You're welcome"));
  assert.ok(conversationalReplyFor('How can you help me?')!.includes('find products'));
  assert.ok(conversationalReplyFor('What can you do')!.includes('compare'));
});

test('shopping turns are never treated as small talk', () => {
  for (const message of [
    'hi, do you have wireless headphones?',
    'find red t-shirts under $50',
    'show me the highest selling stores',
    'compare the top two speakers',
  ]) {
    assert.equal(isSmallTalk(message), false, message);
  }
});

test('product intent detection', () => {
  assert.equal(hasProductIntent('find wireless headphones'), true);
  assert.equal(hasProductIntent('do you ship internationally?'), true);
  assert.equal(hasProductIntent('hello there, nice weather today'), false);
  assert.equal(hasProductIntent('what can you do'), false);
});

test('conversationalReplyFor returns null for real questions', () => {
  assert.equal(conversationalReplyFor("what's your return policy?"), null);
  assert.equal(conversationalReplyFor('how do refunds work'), null);
});

test('shouldAttachCatalogMatches suppresses catalog matches for show_message unless an image was attached', () => {
  assert.equal(shouldAttachCatalogMatches('show_message', false), false);
  assert.equal(shouldAttachCatalogMatches('show_message', true), true);
  assert.equal(shouldAttachCatalogMatches('navigate_to_search', false), true);
  assert.equal(shouldAttachCatalogMatches('navigate_to_product', false), true);
});
