import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..', '..', '..', '..');
const MIGRATIONS_DIR = join(REPO_ROOT, 'supabase', 'migrations');
const CHECKOUT_ROUTE = join(REPO_ROOT, 'apps', 'api', 'src', 'routes', 'checkout.ts');

const PRIVILEGED_RPCS = [
  'create_store_order_atomic',
  'decrement_stock_atomic',
  'restore_stock_atomic',
  'admin_gmv_cents',
  'set_product_embedding',
  'set_store_embedding',
];

test('every privileged SECURITY DEFINER RPC revokes PUBLIC execute after its latest definition', () => {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.ok(files.length > 0, 'expected SQL migrations in supabase/migrations');

  const combined = files
    .map((f) => `-- FILE: ${f}\n${readFileSync(join(MIGRATIONS_DIR, f), 'utf-8')}`)
    .join('\n');

  for (const fnName of PRIVILEGED_RPCS) {
    const defRegex = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${fnName}\\s*\\(`, 'gi');
    let lastDefIndex = -1;
    for (const match of combined.matchAll(defRegex)) {
      lastDefIndex = match.index ?? -1;
    }
    assert.ok(lastDefIndex >= 0, `expected migration definition for public.${fnName}`);

    const tailAfterDef = combined.slice(lastDefIndex);
    const revokeRegex = new RegExp(
      `REVOKE\\s+(?:EXECUTE|ALL)\\s+ON\\s+FUNCTION\\s+public\\.${fnName}\\s*\\([^)]*\\)\\s+FROM\\s+[^;]*\\bPUBLIC\\b`,
      'i'
    );
    assert.ok(
      revokeRegex.test(tailAfterDef),
      `public.${fnName} is missing REVOKE ... FROM PUBLIC after its latest CREATE OR REPLACE FUNCTION`
    );
  }
});

test('migration 2011 uses valid quoted string literals in guard_review_insert_fields', () => {
  const sql = readFileSync(join(MIGRATIONS_DIR, '2011_lock_create_order_atomic_and_rls.sql'), 'utf-8');
  assert.ok(sql.includes("'service_role'"), 'service_role literal must be single-quoted in PL/pgSQL');
  assert.ok(sql.includes("'published'"), 'published literal must be single-quoted in PL/pgSQL');
});

test('checkout route does not invoke dropped RPCs from migration 2002', () => {
  const src = readFileSync(CHECKOUT_ROUTE, 'utf-8');
  assert.equal(/\.rpc\(\s*['"]cancel_order_restock['"]/.test(src), false);
  assert.equal(/\.rpc\(\s*['"]restock_order_items['"]/.test(src), false);
  assert.ok(src.includes('restore_stock_atomic'));
});
