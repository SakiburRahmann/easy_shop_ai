import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeIlikeWildcard, sanitizeBrandFilter } from './query-sanitize.js';

test('sanitizeBrandFilter accepts normal, unicode and apostrophe brand names', () => {
  assert.deepEqual(sanitizeBrandFilter('PixelCraft'), { ok: true, value: 'PixelCraft' });
  assert.deepEqual(sanitizeBrandFilter('  Kuro Atelier  '), { ok: true, value: 'Kuro Atelier' });
  assert.deepEqual(sanitizeBrandFilter('家电 & Crafts-2'), { ok: true, value: '家电 & Crafts-2' });
  assert.deepEqual(sanitizeBrandFilter("O'Brien"), { ok: true, value: "O'Brien" });
});

test('sanitizeBrandFilter treats empty/whitespace/null as no filter', () => {
  assert.deepEqual(sanitizeBrandFilter(''), { ok: true, value: '' });
  assert.deepEqual(sanitizeBrandFilter('   '), { ok: true, value: '' });
  assert.deepEqual(sanitizeBrandFilter(null), { ok: true, value: '' });
  assert.deepEqual(sanitizeBrandFilter(undefined), { ok: true, value: '' });
});

test('sanitizeBrandFilter escapes ilike wildcards so they match literally', () => {
  assert.deepEqual(sanitizeBrandFilter('50% Off'), { ok: true, value: '50\\% Off' });
  assert.deepEqual(sanitizeBrandFilter('A_B'), { ok: true, value: 'A\\_B' });
  assert.deepEqual(sanitizeBrandFilter('%'), { ok: true, value: '\\%' });
  assert.equal(escapeIlikeWildcard('a%b_c\\d'), 'a\\%b\\_c\\\\d');
});

test('sanitizeBrandFilter rejects SQL/meta syntax with a 400-shaped result', () => {
  // Live 500 evidence 2026-12-06: this exact value reached PostgREST/upstream
  // WAF and its HTML error page leaked through DB_ERROR.
  const sqli = sanitizeBrandFilter("' OR 1=1 --");
  assert.equal(sqli.ok, false);
  assert.match((sqli as { reason: string }).reason, /unsupported characters/);

  for (const hostile of ['a;DROP TABLE x', 'a"b', 'a--b', 'a/*b', 'a*/b', 'a\\b']) {
    const r = sanitizeBrandFilter(hostile);
    assert.equal(r.ok, false, `expected rejection for ${hostile}`);
  }
});

test('sanitizeBrandFilter rejects over-length values', () => {
  const r = sanitizeBrandFilter('x'.repeat(101));
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /too long/);
});
