import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeStoreReviewRating, validateStoreReviewDraft } from './store-review-helpers';

test('normalizeStoreReviewRating clamps ratings into 1..5', () => {
  assert.equal(normalizeStoreReviewRating(0), 1);
  assert.equal(normalizeStoreReviewRating(6), 5);
  assert.equal(normalizeStoreReviewRating(4.2), 4);
  assert.equal(normalizeStoreReviewRating(Number.NaN), 5);
});

test('validateStoreReviewDraft rejects short bodies and normalizes valid submissions', () => {
  const shortRes = validateStoreReviewDraft({ rating: 5, title: '  Great ', body: ' ok ' });
  assert.equal(shortRes.ok, false);

  const valid = validateStoreReviewDraft({ rating: 4.8, title: '  Fast shipping  ', body: '  Packed carefully.  ' });
  assert.deepEqual(valid, {
    ok: true,
    rating: 5,
    title: 'Fast shipping',
    body: 'Packed carefully.',
  });

  const noTitle = validateStoreReviewDraft({ rating: 3, title: '   ', body: 'Smooth delivery overall' });
  assert.deepEqual(noTitle, {
    ok: true,
    rating: 3,
    title: undefined,
    body: 'Smooth delivery overall',
  });
});
