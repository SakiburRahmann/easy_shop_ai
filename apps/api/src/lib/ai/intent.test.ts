import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationalReplyFor,
  hasProductIntent,
  isSmallTalk,
  isStoreDirectoryFallbackQuery,
  shouldAttachCatalogMatches,
  shouldFallbackToSearch,
} from './intent.js';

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

test('product intent detection avoids brand/policy substring false positives', () => {
  assert.equal(hasProductIntent('find wireless headphones'), true);
  assert.equal(hasProductIntent('do you ship internationally?'), true);
  assert.equal(hasProductIntent('I want to buy a desk lamp'), true);
  assert.equal(hasProductIntent('hello there, nice weather today'), false);
  assert.equal(hasProductIntent('what can you do'), false);
  assert.equal(hasProductIntent('How does buyer protection work on EasyShop?'), false);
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

test('shouldFallbackToSearch honors explicit show_message and avoids fallback navigation', () => {
  assert.equal(shouldFallbackToSearch('show_message', false, 'How do I return an order on EasyShop?'), false);
  assert.equal(shouldFallbackToSearch('show_message', false, 'How does buyer protection work?'), false);
  assert.equal(shouldFallbackToSearch('show_message', true, 'Match this photo'), true);
  assert.equal(shouldFallbackToSearch('navigate_to_search', false, 'wireless headphones'), false);
  assert.equal(shouldFallbackToSearch('', false, 'find wireless headphones'), true);
});

test('isStoreDirectoryFallbackQuery ignores EasyShop brand name', () => {
  assert.equal(isStoreDirectoryFallbackQuery('How does EasyShop work?'), false);
  assert.equal(isStoreDirectoryFallbackQuery('Browse ceramic stores near me'), true);
  assert.equal(isStoreDirectoryFallbackQuery('Find artisanal home decor shops'), true);
});

test('multi-word greetings, platform overview, and seller onboarding get instant conversational replies', () => {
  assert.ok(conversationalReplyFor('hi there!')?.includes('EasyShop AI'));
  assert.ok(conversationalReplyFor('Thank you so much!')?.includes('welcome'));
  assert.ok(conversationalReplyFor('What is EasyShop?')?.includes('multi-store marketplace'));
  assert.ok(conversationalReplyFor('How do I open a store on EasyShop?')?.includes('/seller'));
  assert.equal(conversationalReplyFor('Find artisanal ceramic stores'), null);
  assert.equal(conversationalReplyFor('Show me wireless headphones'), null);
});
