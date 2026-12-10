import test from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { filterThemesByCategory, formatThemeCategoryLabel } from './themes-helpers';

test('formatThemeCategoryLabel resolves every taxonomy ID to human display text', () => {
  assert.equal(formatThemeCategoryLabel('all'), 'All designs');
  assert.equal(formatThemeCategoryLabel('fashion-apparel'), 'Fashion & Apparel');
  assert.equal(
    formatThemeCategoryLabel('services-bookings-events'),
    'Services, Bookings & Events',
  );
  for (const cat of BUSINESS_TAXONOMY) {
    const label = formatThemeCategoryLabel(cat.id);
    assert.equal(label, cat.name);
    assert.ok(!label.includes('-'), `expected non-slug label for ${cat.id}, got ${label}`);
  }
});

test('filterThemesByCategory returns all for "all" and exact category matches otherwise', () => {
  const sample = [
    { id: '1', categoryId: 'fashion-apparel' },
    { id: '2', categoryId: 'electronics-tech' },
    { id: '3', categoryId: 'fashion-apparel' },
  ];
  assert.equal(filterThemesByCategory(sample, 'all').length, 3);
  assert.deepEqual(
    filterThemesByCategory(sample, 'fashion-apparel').map((x) => x.id),
    ['1', '3'],
  );
  assert.deepEqual(filterThemesByCategory(sample, 'pets'), []);
});
