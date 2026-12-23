import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveBreakerState,
  formatRouteTagLabel,
  normalizeAIUsage,
  orderedRouteEntries,
  routeShare,
  usagePercent,
} from './admin-ai-usage';

const VALID_PAYLOAD = {
  day: '2026-12-24',
  tokensUsed: 1500,
  budget: 10000,
  softBudget: 8000,
  breakerState: 'normal',
  ledgerDegraded: false,
  byRoute: { 'store-chat': 900, 'platform-ai': 400, unattributed: 200 },
};

test('normalizeAIUsage decodes a valid payload as-is', () => {
  const usage = normalizeAIUsage(VALID_PAYLOAD);
  assert.ok(usage);
  assert.equal(usage.day, '2026-12-24');
  assert.equal(usage.tokensUsed, 1500);
  assert.equal(usage.budget, 10000);
  assert.equal(usage.softBudget, 8000);
  assert.equal(usage.breakerState, 'normal');
  assert.equal(usage.ledgerDegraded, false);
  assert.deepEqual(usage.byRoute, { 'store-chat': 900, 'platform-ai': 400, unattributed: 200 });
});

test('normalizeAIUsage rejects junk payloads instead of guessing', () => {
  assert.equal(normalizeAIUsage(null), null);
  assert.equal(normalizeAIUsage('nope'), null);
  assert.equal(normalizeAIUsage([]), null);
  assert.equal(normalizeAIUsage({}), null, 'missing day is a contract violation');
  assert.equal(normalizeAIUsage({ ...VALID_PAYLOAD, day: '24-12-2026' }), null, 'day must be a UTC day key');
  assert.equal(normalizeAIUsage({ ...VALID_PAYLOAD, tokensUsed: '1500' }), null, 'string totals are junk, not zero');
  assert.equal(normalizeAIUsage({ ...VALID_PAYLOAD, budget: 0 }), null, 'budget <= 0 is un-decodable');
  assert.equal(normalizeAIUsage({ ...VALID_PAYLOAD, softBudget: -1 }), null);
});

test('normalizeAIUsage recomputes a breakerState that contradicts the thresholds', () => {
  const usage = normalizeAIUsage({ ...VALID_PAYLOAD, breakerState: 'normal', tokensUsed: 10000 });
  assert.ok(usage);
  assert.equal(usage.breakerState, 'exhausted', 'used >= budget must read exhausted');
  const economy = normalizeAIUsage({ ...VALID_PAYLOAD, breakerState: 'bogus', tokensUsed: 8000 });
  assert.ok(economy);
  assert.equal(economy.breakerState, 'economy', 'unknown mode falls back to the threshold math');
});

test('normalizeAIUsage filters junk byRoute rows but keeps legit zeros', () => {
  const usage = normalizeAIUsage({
    ...VALID_PAYLOAD,
    byRoute: { 'store-chat': 900, 'seller-ai': -5, 'platform-ai': Number.NaN, bogus: 'x', 'future-tag': 0 },
  });
  assert.ok(usage);
  assert.deepEqual(usage.byRoute, { 'store-chat': 900, 'future-tag': 0 }, 'negative, NaN and non-numeric rows are dropped; legit zeros stay');
});

test('deriveBreakerState mirrors the API ladder exactly', () => {
  assert.equal(deriveBreakerState(7999, 8000, 10000), 'normal');
  assert.equal(deriveBreakerState(8000, 8000, 10000), 'economy', 'soft boundary is inclusive');
  assert.equal(deriveBreakerState(9999, 8000, 10000), 'economy');
  assert.equal(deriveBreakerState(10000, 8000, 10000), 'exhausted', 'hard boundary is inclusive');
});

test('orderedRouteEntries: canonical surfaces first, future tags alphabetical', () => {
  assert.deepEqual(orderedRouteEntries({ 'z-tag': 1, 'platform-ai': 2, 'a-tag': 3, unattributed: 4 }), [
    ['platform-ai', 2],
    ['unattributed', 4],
    ['a-tag', 3],
    ['z-tag', 1],
  ]);
  assert.deepEqual(orderedRouteEntries({}), []);
});

test('formatRouteTagLabel maps known tags and humanizes unknown ones', () => {
  assert.equal(formatRouteTagLabel('platform-ai'), 'Platform AI');
  assert.equal(formatRouteTagLabel('store-chat'), 'Store chat');
  assert.equal(formatRouteTagLabel('seller-ai'), 'Seller AI');
  assert.equal(formatRouteTagLabel('unattributed'), 'Unattributed');
  assert.equal(formatRouteTagLabel('batch-enrichment'), 'Batch enrichment');
  assert.equal(formatRouteTagLabel(''), 'Unattributed');
});

test('usagePercent clamps into 0..100 and never divides by zero', () => {
  assert.equal(usagePercent(5000, 10000), 50);
  assert.equal(usagePercent(20000, 10000), 100);
  assert.equal(usagePercent(0, 10000), 0);
  assert.equal(usagePercent(100, 0), 0);
  assert.equal(usagePercent(Number.NaN, 100), 0);
});

test('routeShare renders a percent or an honest dash before any spend exists', () => {
  assert.equal(routeShare(250, 1000), '25%');
  assert.equal(routeShare(0, 0), '—', 'no spend yet means no share, not 0%');
  assert.equal(routeShare(250, Number.NaN), '—');
});
