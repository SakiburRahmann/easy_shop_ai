import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRevenueYAxisTicks } from './overview-chart-helpers';

test('buildRevenueYAxisTicks returns clean top, mid, and zero labels for positive revenue', () => {
  assert.deepEqual(buildRevenueYAxisTicks(240000, 'USD'), [
    { pct: 100, label: '$2.4k' },
    { pct: 50, label: '$1.2k' },
    { pct: 0, label: '$0' },
  ]);
  assert.deepEqual(buildRevenueYAxisTicks(8000, 'EUR'), [
    { pct: 100, label: 'EUR 80' },
    { pct: 50, label: 'EUR 40' },
    { pct: 0, label: 'EUR 0' },
  ]);
});

test('buildRevenueYAxisTicks handles zero or non-finite max values without crashing', () => {
  assert.deepEqual(buildRevenueYAxisTicks(0, 'USD'), [
    { pct: 100, label: '$0' },
    { pct: 0, label: '$0' },
  ]);
  assert.deepEqual(buildRevenueYAxisTicks(Number.NaN, 'USD'), [
    { pct: 100, label: '$0' },
    { pct: 0, label: '$0' },
  ]);
});
