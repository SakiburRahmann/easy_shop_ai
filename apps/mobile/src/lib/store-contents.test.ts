import test from 'node:test';
import assert from 'node:assert/strict';
import { pickMobileStoreContents } from './commerce-helpers.js';

const ROWS = [
  { id: 'c1', kind: 'announcement', title: 'Holiday sale', body: '20% off everything' },
  { id: 'c2', kind: 'policy', title: 'Refund policy', body: 'Returns accepted within 30 days.' },
  { id: 'c3', kind: 'page', title: 'About us', body: 'Family-run since 2024.' },
];

test('pickMobileStoreContents normalizes rows into display cards', () => {
  const cards = pickMobileStoreContents(ROWS);
  assert.equal(cards.length, 3);
  const first = cards[0];
  const third = cards[2];
  assert.ok(first && third, 'three cards expected');
  assert.deepEqual(first, { id: 'c1', kind: 'announcement', title: 'Holiday sale', body: '20% off everything' });
  assert.equal(third.kind, 'page');
});

test('pickMobileStoreContents drops malformed and unknown-kind rows', () => {
  const dirty = [
    null,
    'junk',
    { kind: 'newsletter', title: 'Spam', body: 'no' },
    { kind: 'policy', title: '   ', body: 'blank title' },
    { title: 'no kind' },
    ...ROWS,
  ] as unknown as Parameters<typeof pickMobileStoreContents>[0];
  const cards = pickMobileStoreContents(dirty);
  assert.equal(cards.length, 3);
  assert.ok(cards.every((c) => c.title.length > 0 && c.kind.length > 0));
});

test('pickMobileStoreContents caps at the web renderer limit of 6', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, kind: 'page', title: `Page ${i}` }));
  assert.equal(pickMobileStoreContents(many).length, 6);
  assert.equal(pickMobileStoreContents(many, 3).length, 3);
});

test('pickMobileStoreContents tolerates absent or non-array payloads', () => {
  assert.deepEqual(pickMobileStoreContents(undefined), []);
  assert.deepEqual(pickMobileStoreContents(null), []);
  assert.deepEqual(pickMobileStoreContents('nope' as unknown as Parameters<typeof pickMobileStoreContents>[0]), []);
  const synthesized = pickMobileStoreContents([{ kind: 'policy', title: 'No id row' }]);
  assert.equal(synthesized[0]!.id, 'policy:No id row');
});
