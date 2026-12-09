import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnalyticsCards,
  computeAovCents,
  setupChecklistProgress,
  type SellerOverviewKpis,
} from './seller-analytics.js';

test('computeAovCents divides and guards degenerate inputs', () => {
  assert.equal(computeAovCents(10000, 4), 2500);
  assert.equal(computeAovCents(9999, 3), 3333, 'rounds to whole cents');
  assert.equal(computeAovCents(5000, 0), 0, 'no orders -> no AOV, never NaN');
  assert.equal(computeAovCents(-5, 2), 0);
  assert.equal(computeAovCents(Number.NaN, 2), 0);
  assert.equal(computeAovCents(100, Number.NaN), 0);
});

test('setupChecklistProgress counts the three onboarding gates', () => {
  const full = setupChecklistProgress({ hasProducts: true, hasPublishedWebsite: true, hasBranding: true });
  assert.deepEqual(full, { done: 3, total: 3, pct: 100 });
  const partial = setupChecklistProgress({ hasProducts: true, hasPublishedWebsite: false, hasBranding: true });
  assert.deepEqual(partial, { done: 2, total: 3, pct: 67 });
  assert.deepEqual(setupChecklistProgress(null), { done: 0, total: 3, pct: 0 });
  assert.deepEqual(setupChecklistProgress(undefined), { done: 0, total: 3, pct: 0 });
});

test('buildAnalyticsCards mirrors the web KPI tiles with correct kinds', () => {
  const kpis: SellerOverviewKpis = {
    totalRevenueCents: 120000,
    ordersCount: 10,
    activeProductsCount: 7,
    escalatedChatsCount: 2,
    abandonedItemsCount: 4,
    newLeadsCount: 3,
    liveVisitors: 5,
  };
  const cards = buildAnalyticsCards(kpis, [{ status: 'delivered' }, { status: 'cancelled' }]);
  const byLabel = Object.fromEntries(cards.map((c) => [c.label, c]));

  assert.equal(byLabel['Revenue']!.value, 120000);
  assert.equal(byLabel['Revenue']!.kind, 'money');
  assert.equal(byLabel['Avg order value']!.value, 12000, 'AOV derived from the same KPI numbers');
  assert.equal(byLabel['Orders']!.value, 10);
  assert.equal(byLabel['Live visitors']!.value, 5);
  assert.equal(byLabel['Cancelled / refunded']!.value, 50, '1 of 2 recent orders (delivered, cancelled) cancelled -> 50%');
  assert.equal(byLabel['Cancelled / refunded']!.kind, 'pct');
  assert.equal(cards.length, 8);
});

test('buildAnalyticsCards survives missing kpis and empty orders', () => {
  const cards = buildAnalyticsCards(null, []);
  assert.equal(cards.every((c) => c.value === 0), true, 'all cards degrade to zero, never NaN');
  assert.equal(cards.find((c) => c.label === 'Cancelled / refunded')!.value, 0);
});
