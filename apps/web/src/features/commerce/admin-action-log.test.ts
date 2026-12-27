import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActionLogQuery,
  formatActionLabel,
  formatEntityKind,
  normalizeActionEntry,
  normalizeActionLog,
  shortId,
  summarizeDetails,
} from './admin-action-log';

test('buildActionLogQuery mirrors barrel buildQuery semantics: empty values are skipped, ? only when needed', () => {
  assert.equal(
    buildActionLogQuery({ page: 2, limit: 15, entityKind: 'store' }),
    '?page=2&limit=15&entityKind=store',
  );
  assert.equal(
    buildActionLogQuery({ page: 1, limit: 15, actorId: undefined, entityKind: '', entityId: null as unknown as string }),
    '?page=1&limit=15',
    'undefined / empty-string / null filters are omitted, like the barrel builder',
  );
  assert.equal(buildActionLogQuery({ page: 1, limit: 15 }), '?page=1&limit=15');
});

test('normalizeActionLog maps raw trail rows to camelCase entries with pagination meta', () => {
  const page = normalizeActionLog(
    [
      {
        id: 'log-1',
        actor_id: 'ignored-snake-case',
        actorId: 'admin-uuid',
        action: 'store.status_update',
        entityKind: 'store',
        entityId: 'store-uuid',
        details: { status: { from: 'active', to: 'suspended' } },
        createdAt: '2026-12-17T02:10:00Z',
      },
      { id: 'log-2', actorId: 'admin-uuid', action: 'user.role_update', createdAt: '2026-12-17T02:11:00Z' },
      'junk-row',
      { noId: true },
    ],
    { page: 2, limit: 15, total: 40, totalPages: 3 },
    2,
    15,
  );

  assert.equal(page.items.length, 2, 'junk rows are dropped, not guessed');
  assert.equal(page.items[0]?.actorId, 'admin-uuid');
  assert.deepEqual(page.items[0]?.details, { status: { from: 'active', to: 'suspended' } });
  assert.equal(page.items[0]?.entityKind, 'store');
  assert.equal(page.items[1]?.entityKind, '');
  assert.deepEqual(page.items[1]?.details, {});
  assert.equal(page.meta.total, 40);
  assert.equal(page.meta.totalPages, 3);
  assert.equal(page.meta.page, 2);
});

test('normalizeActionEntry tolerates missing details and non-object rows', () => {
  assert.equal(normalizeActionEntry('nope'), null);
  assert.equal(normalizeActionEntry({}), null, 'a row without an id is not an entry');
  const entry = normalizeActionEntry({ id: 'log-9', actorId: 'a', action: 'x', details: 'broken' });
  assert.ok(entry);
  assert.deepEqual(entry.details, {});
});

test('formatActionLabel turns stable snake_case verbs into readable labels and passes unknowns through', () => {
  assert.equal(formatActionLabel('store.status_update'), 'Store status update');
  assert.equal(formatActionLabel('product.batch_status'), 'Product batch status');
  assert.equal(formatActionLabel('user.role_update'), 'User role update');
  assert.equal(formatActionLabel('moderation.status_update'), 'Moderation status update');
  assert.equal(formatActionLabel('product.featured_update'), 'Product featured update');
  assert.equal(formatActionLabel('Free-form text!'), 'Free-form text!', 'already-readable text is untouched');
  assert.equal(formatActionLabel(''), '');
});

test('formatEntityKind maps the audit entity kinds and passes unknowns through', () => {
  assert.equal(formatEntityKind('store'), 'Store');
  assert.equal(formatEntityKind('product'), 'Product');
  assert.equal(formatEntityKind('product-review'), 'Product review');
  assert.equal(formatEntityKind('store-review'), 'Store review');
  assert.equal(formatEntityKind('qna'), 'Q&A');
  assert.equal(formatEntityKind('user'), 'User');
  assert.equal(formatEntityKind(''), '');
});

test('summarizeDetails renders from/to captures, batch reports and plain values on one line', () => {
  assert.equal(
    summarizeDetails({ status: { from: 'active', to: 'suspended' } }),
    'status: active → suspended',
  );
  assert.equal(
    summarizeDetails({ status: { from: null, to: 'seller' } }),
    'status: — → seller',
    'missing from-value renders as an em dash, not "null"',
  );
  assert.equal(
    summarizeDetails({ status: { from: 'customer', to: 'seller' }, batch: { requested: 100, notFound: 3 } }),
    'status: customer → seller · batch: 100 requested, 97 applied, 3 not found',
  );
  assert.equal(summarizeDetails({ isFeatured: { from: false, to: true } }), 'isFeatured: false → true');
  assert.equal(summarizeDetails({ note: 'restock request' }), 'note: restock request');
  assert.equal(summarizeDetails({}), null, 'empty details render as nothing, not an empty line');
  assert.equal(summarizeDetails({ nested: { deep: { too: 1 } } }), null, 'unrenderable objects are skipped');
});

test('shortId keeps short ids whole and truncates uuids with the full value in title', () => {
  assert.equal(shortId('small'), 'small');
  assert.equal(shortId('1234567890'), '1234567890', 'exactly 10 chars is not truncated');
  const truncated = shortId('9f1c2b3a-4d5e-4f6a-8b7c-1d2e3f4a5b6c');
  assert.equal(truncated, '9f1c2b3a-4…');
  assert.ok(truncated.length < 36);
});
