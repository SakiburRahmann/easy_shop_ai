import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centsToDollarsInput,
  dollarsInputToCents,
  formatCountLabel,
  getCategoryName,
  normalizeAuthEmail,
  formatFacetPriceBucketLabel,
  pickFirstAvailableServiceSlot,
  shouldShowSellerStudioNav,
  resolveProductSlug,
  isSemanticFallbackResults,
  shouldShowStickyBuyBar,
  normalizeStoreSort,
  normalizePageParam,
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

test('formatFacetPriceBucketLabel formats under, range, and open-ended buckets', () => {
  assert.equal(formatFacetPriceBucketLabel({ label: 'under_$25', minPriceCents: 0, maxPriceCents: 2500 }), 'Under $25');
  assert.equal(formatFacetPriceBucketLabel({ label: '$25_to_$50', minPriceCents: 2500, maxPriceCents: 5000 }), '$25 - $50');
  assert.equal(formatFacetPriceBucketLabel({ label: '$250_and_up', minPriceCents: 25000, maxPriceCents: null }), '$250+');
});

test('pickFirstAvailableServiceSlot skips unavailable slots', () => {
  assert.equal(
    pickFirstAvailableServiceSlot([
      { date: '2026-12-08', startTime: '09:00', endTime: '10:00', available: false },
      { date: '2026-12-08', startTime: '11:00', endTime: '12:00', available: true },
    ])?.startTime,
    '11:00',
  );
  assert.equal(
    pickFirstAvailableServiceSlot([{ startTime: '09:00', endTime: '10:00', available: false }]),
    null,
  );
});

test('shouldShowSellerStudioNav only exposes Seller Studio for seller/admin profiles', () => {
  assert.equal(shouldShowSellerStudioNav(null), false);
  assert.equal(shouldShowSellerStudioNav(undefined), false);
  assert.equal(shouldShowSellerStudioNav({ role: 'customer' }), false);
  assert.equal(shouldShowSellerStudioNav({ role: 'seller' }), true);
  assert.equal(shouldShowSellerStudioNav({ role: 'super_admin' }), true);
});

test('isSemanticFallbackResults fires only for a real query plus the API semantic flag', () => {
  // Gibberish query, API confirmed the lexical miss served semantic neighbors.
  assert.equal(isSemanticFallbackResults('zzxq qqzz', { semantic: true }), true);
  assert.equal(isSemanticFallbackResults('  ', { semantic: true }), false);
  // Lexical hits never carry the flag — and a missing/undefined flag must not trip it.
  assert.equal(isSemanticFallbackResults('headphones', { semantic: false }), false);
  assert.equal(isSemanticFallbackResults('headphones', {}), false);
  assert.equal(isSemanticFallbackResults('headphones', null), false);
  assert.equal(isSemanticFallbackResults('headphones', undefined), false);
  // Facet/filter browsing has no query — never shows the notice.
  assert.equal(isSemanticFallbackResults('', { semantic: true }), false);
  assert.equal(isSemanticFallbackResults(null, { semantic: true }), false);
  assert.equal(isSemanticFallbackResults(undefined, { semantic: true }), false);
});

test('shouldShowStickyBuyBar only on mobile with the buy box fully scrolled past', () => {
  // Mobile, buy box scrolled above the viewport top -> bar slides up.
  assert.equal(shouldShowStickyBuyBar(true, -1), true);
  assert.equal(shouldShowStickyBuyBar(true, -320), true);
  // Buy box still partially visible (bottom at/above 0) -> no bar yet.
  assert.equal(shouldShowStickyBuyBar(true, 0), false);
  assert.equal(shouldShowStickyBuyBar(true, 48), false);
  assert.equal(shouldShowStickyBuyBar(true, 1164), false);
  // Desktop (>= 1024px) never shows the bar, even when scrolled far past.
  assert.equal(shouldShowStickyBuyBar(false, -500), false);
});

// ---------------------------------------------------------------------------
// normalizeStoreSort + normalizePageParam — /stores hostile-param hardening
// (lane sweep cycle-2 findings, 2026-12-11).
// ---------------------------------------------------------------------------

test('normalizeStoreSort passes canonical sorts and falls back to featured', () => {
  assert.equal(normalizeStoreSort('featured'), 'featured');
  assert.equal(normalizeStoreSort('most_followed'), 'most_followed');
  assert.equal(normalizeStoreSort('!@#bad'), 'featured');
  assert.equal(normalizeStoreSort(null), 'featured');
  assert.equal(normalizeStoreSort('  BEST_SELLING '), 'best_selling');
});

test('normalizePageParam degrades hostile pages to 1 and keeps legal ones', () => {
  assert.equal(normalizePageParam('3'), '3');
  assert.equal(normalizePageParam('0'), '1');
  assert.equal(normalizePageParam('-5'), '1');
  assert.equal(normalizePageParam('abc'), '1');
  assert.equal(normalizePageParam('999999999999999999999'), '1'); // unsafe int
  assert.equal(normalizePageParam(null), '1');
  assert.equal(normalizePageParam('12abc'), '1'); // parseInt prefix — rejected
});
