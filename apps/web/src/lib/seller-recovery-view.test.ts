import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatAbandonedAge,
  summarizeAbandonedItems,
  isQuoteRespondLocked,
  type AbandonedItemLine,
} from './seller-recovery-view';

const NOW = new Date('2026-12-18T02:00:00Z');

test('formatAbandonedAge renders just-now / minutes / hours / days bands', () => {
  assert.equal(formatAbandonedAge('2026-12-18T01:59:40Z', NOW), 'just now');
  assert.equal(formatAbandonedAge('2026-12-18T01:53:00Z', NOW), '7m ago');
  assert.equal(formatAbandonedAge('2026-12-18T00:02:00Z', NOW), '1h ago');
  assert.equal(formatAbandonedAge('2026-12-17T14:00:00Z', NOW), '12h ago');
  assert.equal(formatAbandonedAge('2026-12-16T02:00:00Z', NOW), '2d ago');
});

test('formatAbandonedAge refuses missing, malformed, and future timestamps', () => {
  // No label at all beats a guessed label: future = clock skew, not age.
  assert.equal(formatAbandonedAge(null, NOW), null);
  assert.equal(formatAbandonedAge(undefined, NOW), null);
  assert.equal(formatAbandonedAge('', NOW), null);
  assert.equal(formatAbandonedAge('not-a-date', NOW), null);
  assert.equal(formatAbandonedAge('2026-12-18T02:00:05Z', NOW), null);
});

test('summarizeAbandonedItems merges duplicate titles and shows unit counts', () => {
  const lines: AbandonedItemLine[] = [
    { title: 'Meridian Wool Coat', qty: 1 },
    { title: 'Meridian Wool Coat', qty: 1 },
    { title: 'Canvas Tote', qty: 1 },
  ];
  assert.equal(summarizeAbandonedItems(lines), 'Meridian Wool Coat x2 + Canvas Tote');
});

test('summarizeAbandonedItems caps visible titles and counts the overflow', () => {
  const lines: AbandonedItemLine[] = [
    { title: 'Coat', qty: 2 },
    { title: 'Tote', qty: 1 },
    { title: 'Scarf', qty: 3 },
    { title: 'Beanie', qty: 1 },
  ];
  // cap=2 shows two titles; "+2 more" counts the two hidden distinct titles.
  assert.equal(summarizeAbandonedItems(lines, 2), 'Coat x2 + Tote +2 more');
  assert.equal(summarizeAbandonedItems(lines, 1), 'Coat x2 +3 more');
  assert.equal(summarizeAbandonedItems(lines, 4), 'Coat x2 + Tote + Scarf x3 + Beanie');
});

test('summarizeAbandonedItems drops blank titles and bad quantities honestly', () => {
  assert.equal(summarizeAbandonedItems([]), '');
  assert.equal(summarizeAbandonedItems([{ title: '   ', qty: 3 }]), '');
  assert.equal(summarizeAbandonedItems([{ title: 'Coat', qty: 0 }]), 'Coat');
  assert.equal(summarizeAbandonedItems([{ title: 'Coat', qty: Number.NaN }]), 'Coat');
  assert.equal(summarizeAbandonedItems(undefined as unknown as AbandonedItemLine[]), '');
});

test('isQuoteRespondLocked guards exactly the buyer-owned terminal states', () => {
  assert.equal(isQuoteRespondLocked('accepted'), true);
  // A converted quote became an order — its terms are the deal's history.
  assert.equal(isQuoteRespondLocked('converted'), true);
  assert.equal(isQuoteRespondLocked('requested'), false);
  assert.equal(isQuoteRespondLocked('quoted'), false);
  // Re-opening a declined quote is a legitimate seller action.
  assert.equal(isQuoteRespondLocked('declined'), false);
  assert.equal(isQuoteRespondLocked('unknown'), false);
});
