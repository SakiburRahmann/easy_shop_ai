import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centsToDollarsInput,
  dollarsInputToCents,
  formatCountLabel,
  getCategoryName,
  normalizeAuthEmail,
  resolveProductSlug,
} from './marketplace-helpers';

test('getCategoryName resolves BUSINESS_TAXONOMY IDs and humanizes unknown slugs', () => {
  assert.equal(getCategoryName('electronics-tech'), 'Electronics & Tech');
  assert.equal(getCategoryName('fashion-apparel'), 'Fashion & Apparel');
  assert.equal(getCategoryName('custom-gear'), 'Custom Gear');
  assert.equal(getCategoryName(''), 'Marketplace');
});

test('formatCountLabel handles singular and plural cleanly', () => {
  assert.equal(formatCountLabel(1, 'rating'), '1 rating');
  assert.equal(formatCountLabel(0, 'rating'), '0 ratings');
  assert.equal(formatCountLabel(3, 'follower'), '3 followers');
  assert.equal(formatCountLabel(1, 'product'), '1 product');
});

test('normalizeAuthEmail trims and lowercases email addresses', () => {
  assert.equal(normalizeAuthEmail('  User.Name@Gmail.COM '), 'user.name@gmail.com');
});

test('dollarsInputToCents and centsToDollarsInput round-trip USD filter amounts', () => {
  assert.equal(dollarsInputToCents('50'), '5000');
  assert.equal(dollarsInputToCents('12.99'), '1299');
  assert.equal(dollarsInputToCents('-5'), '');
  assert.equal(dollarsInputToCents(''), '');
  assert.equal(centsToDollarsInput('5000'), '50');
  assert.equal(centsToDollarsInput('1299'), '12.99');
  assert.equal(centsToDollarsInput(null), '');
});

test('resolveProductSlug supports dynamic param, pathname, and ?slug= query', () => {
  assert.equal(resolveProductSlug('headphones', '/product/headphones', null), 'headphones');
  assert.equal(resolveProductSlug('index', '/product/anc-headphones', null), 'anc-headphones');
  assert.equal(resolveProductSlug('index', '/product', 'anc-headphones'), 'anc-headphones');
  assert.equal(resolveProductSlug('index', '/product', null), 'index');
});
