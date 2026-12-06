import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUpdateUserRole,
  resolveModerationStatusesFilter,
  resolveProductAdminStatus,
  resolveStoreAdminStatus,
} from './admin-policy.js';

test('resolveStoreAdminStatus preserves undefined and draft when featuring', () => {
  assert.equal(resolveStoreAdminStatus(undefined), undefined);
  assert.equal(resolveStoreAdminStatus('draft'), 'draft');
  assert.equal(resolveStoreAdminStatus('hidden'), 'suspended');
  assert.equal(resolveStoreAdminStatus('suspended'), 'suspended');
  assert.equal(resolveStoreAdminStatus('active'), 'active');
});

test('resolveProductAdminStatus preserves draft and archived statuses', () => {
  assert.equal(resolveProductAdminStatus(undefined), undefined);
  assert.equal(resolveProductAdminStatus('draft'), 'draft');
  assert.equal(resolveProductAdminStatus('archived'), 'archived');
  assert.equal(resolveProductAdminStatus('hidden'), 'suspended');
  assert.equal(resolveProductAdminStatus('active'), 'active');
});

test('resolveModerationStatusesFilter includes hidden by default so hidden items can be restored', () => {
  assert.deepEqual(resolveModerationStatusesFilter(undefined), ['flagged', 'published', 'hidden']);
  assert.deepEqual(resolveModerationStatusesFilter('hidden'), ['hidden']);
  assert.deepEqual(resolveModerationStatusesFilter('bogus'), ['flagged', 'published', 'hidden']);
});

test('canUpdateUserRole blocks self-demotion from super_admin', () => {
  assert.equal(canUpdateUserRole('u1', 'u1', 'customer'), false);
  assert.equal(canUpdateUserRole('u1', 'u1', 'seller'), false);
  assert.equal(canUpdateUserRole('u1', 'u1', 'super_admin'), true);
  assert.equal(canUpdateUserRole('u1', 'u2', 'customer'), true);
});
import { sanitizeSearchFilterTerm } from './admin-policy.js';

test('sanitizeSearchFilterTerm strips PostgREST filter operators and wildcards', () => {
  assert.equal(sanitizeSearchFilterTerm(undefined), '');
  assert.equal(sanitizeSearchFilterTerm('   '), '');
  assert.equal(sanitizeSearchFilterTerm('atelier,name.ilike.*'), 'atelier name.ilike.');
  assert.equal(sanitizeSearchFilterTerm('100% wool (organic)_knit'), '100 wool organic knit');
});
