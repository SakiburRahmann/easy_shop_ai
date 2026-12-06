import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const routesDir = path.resolve(import.meta.dirname ?? '.');

test('admin routes embed store currency and use sanitizeSearchFilterTerm across search filters', () => {
  const adminSrc = fs.readFileSync(path.join(routesDir, 'admin.ts'), 'utf8');
  const readSrc = fs.readFileSync(path.join(routesDir, 'admin-read.ts'), 'utf8');
  assert.ok(adminSrc.includes("select('*, stores(name, slug, currency)')"));
  assert.ok(readSrc.includes("select('*, stores(name, slug, currency)', { count: 'exact' })"));
  assert.ok(readSrc.includes('sanitizeSearchFilterTerm(term)'));
  assert.ok(readSrc.includes('.limit(5000)'));
});
