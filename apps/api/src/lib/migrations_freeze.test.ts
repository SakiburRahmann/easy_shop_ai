import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * ARCH-06 — migration freeze guard.
 *
 * .github/workflows/db-migrate.yml applies supabase/migrations/*.sql in
 * shell-glob (lexicographic) order and records the exact basename in
 * public._migration_history (PRIMARY KEY filename, NO checksum):
 *   - renaming an applied file makes it look brand new and RE-EXECUTES it
 *     on production;
 *   - editing an applied file silently diverges the fresh scratch replay
 *     (scripts/backups/migration_dry_run.py replays in filename order) from
 *     what production actually ran;
 *   - a file that sorts before an applied one changes fresh-replay order.
 *
 * Policy enforced here (documented in docs/DESIGN_DOC.md, migrations):
 *   1. filenames match \d{4}[a-z]?_<snake_name>.sql (lowercase);
 *   2. every *.sql is applied and frozen byte-for-byte in
 *      supabase/migrations/migration_freeze.json (sha256);
 *   3. new migrations are APPEND-only: numeric prefix >= the max applied
 *      prefix and the filename sorts after the last applied file; extending
 *      the newest prefix family requires the next b/c letter suffix (2010b
 *      precedent); a brand-new prefix family starts unsuffixed.
 */

const MIGRATIONS_DIR = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const MANIFEST_PATH = fileURLToPath(
  new URL('../../../../supabase/migrations/migration_freeze.json', import.meta.url),
);

interface ManifestEntry {
  file: string;
  sha256: string;
}
interface Manifest {
  version: number;
  policy: string;
  applied: ManifestEntry[];
}

const NAME_PATTERN = /^(\d{4})([a-z]?)_[a-z0-9_]+\.sql$/;

function sha256Of(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function listSqlFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

function readManifest(): Manifest {
  const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
  assert.equal(raw.version, 1, 'migration_freeze.json version must be 1');
  assert.ok(
    Array.isArray(raw.applied) && raw.applied.length > 0,
    'manifest.applied must be a non-empty array',
  );
  return raw;
}

function nextLetter(current: string): string {
  if (current === '' || current === 'a') return 'b';
  if (current === 'z') {
    throw new Error('letter suffix exhausted for this prefix family — start a new 4-digit prefix');
  }
  return String.fromCharCode(current.charCodeAt(0) + 1);
}

test('migration filenames follow the documented convention (0001_name.sql / 2010b_name.sql)', () => {
  const bad = listSqlFiles().filter((f) => !NAME_PATTERN.test(f));
  assert.deepEqual(
    bad,
    [],
    `non-conforming migration filenames (expected \\d{4}[a-z]?_<snake_name>.sql, lowercase): ${bad.join(', ')}`,
  );
});

test('migration_freeze.json is sorted, duplicate-free, conforming, and matches the directory exactly', () => {
  const manifest = readManifest();
  const names = manifest.applied.map((e) => e.file);
  assert.deepEqual(
    names,
    [...names].sort(),
    'manifest entries must be in sorted (apply) order so reviews and diffs stay readable',
  );
  assert.equal(new Set(names).size, names.length, 'manifest lists a filename more than once');
  const nonConforming = names.filter((n) => !NAME_PATTERN.test(n));
  assert.deepEqual(
    nonConforming,
    [],
    `manifest entries that do not match the filename convention: ${nonConforming.join(', ')}`,
  );

  const onDisk = listSqlFiles();
  const phantom = names.filter((n) => !onDisk.includes(n));
  assert.deepEqual(
    phantom,
    [],
    `manifest lists files that no longer exist on disk — renaming/deleting an applied migration re-triggers it on production (_migration_history keys the old basename); undo the rename/delete: ${phantom.join(', ')}`,
  );

  const missing = onDisk.filter((f) => !names.includes(f));
  if (missing.length > 0) {
    const last = names[names.length - 1] ?? '';
    assert.fail(
      `new migration file(s) not frozen yet — APPEND {"file": "<name>", "sha256": "<sha256>"} to supabase/migrations/migration_freeze.json (never insert before or edit existing entries): ${missing.join(', ')}; last applied file: ${last}`,
    );
  }
});

test('applied migrations are frozen byte-for-byte (rename/edit/delete = re-execute or replay divergence)', () => {
  const manifest = readManifest();
  const problems: string[] = [];
  for (const entry of manifest.applied) {
    const path = MIGRATIONS_DIR + entry.file;
    if (!existsSync(path)) {
      problems.push(
        `${entry.file}: MISSING — renamed or deleted; _migration_history still keys the old basename, so the renamed copy re-executes on production. Undo the rename/delete.`,
      );
      continue;
    }
    const actual = sha256Of(path);
    if (actual !== entry.sha256) {
      problems.push(
        `${entry.file}: CONTENT CHANGED — migrations are forward-only; fix forward with a new migration instead of editing an applied file (the dry-run replay and production history have already diverged).`,
      );
    }
  }
  assert.deepEqual(problems, [], problems.join(' | '));
});

test('new migrations are append-only: prefix >= max applied, sorts after last applied, family suffix rules', () => {
  const manifest = readManifest();
  const frozen = new Set(manifest.applied.map((e) => e.file));
  const fresh = listSqlFiles().filter((f) => !frozen.has(f));
  if (fresh.length === 0) return; // nothing new — nothing to police

  const last = manifest.applied[manifest.applied.length - 1];
  assert.ok(last, 'manifest must not be empty');
  const maxPrefixStr = String(
    Math.max(...manifest.applied.map((e) => Number(e.file.slice(0, 4)))),
  ).padStart(4, '0');
  const maxPrefix = Number(maxPrefixStr);

  const extraFamilyLetters = new Map<number, string[]>();
  for (const name of fresh) {
    const match = NAME_PATTERN.exec(name);
    assert.ok(match, `${name}: does not match \\d{4}[a-z]?_<snake_name>.sql`);
    const prefixStr = match[1];
    assert.ok(prefixStr, `${name}: missing numeric prefix`);
    const prefix = Number(prefixStr);
    const letter = match[2] ?? '';

    assert.ok(
      prefix >= maxPrefix,
      `${name}: numeric prefix ${prefixStr} is below the newest applied prefix ${maxPrefixStr} — the file would sort BEFORE applied migrations on a fresh replay while production runs it last. Use a new prefix > ${maxPrefixStr} (or the next letter suffix of the newest family).`,
    );
    assert.ok(
      last && name > last.file,
      `${name}: must sort lexicographically after the last applied migration (${last?.file}) — mid-history insertions break the fresh-replay order production was built with`,
    );

    if (prefix === maxPrefix) {
      const manifestFamily = manifest.applied
        .filter((e) => e.file.startsWith(maxPrefixStr))
        .map((e) => /^(\d{4})([a-z]?)_/.exec(e.file)?.[2] ?? '')
        .filter((l) => l !== '');
      const seen = [...manifestFamily, ...(extraFamilyLetters.get(prefix) ?? [])];
      const expected = nextLetter(seen[seen.length - 1] ?? '');
      assert.ok(
        letter !== '' && letter === expected,
        `${name}: extends the newest prefix family ${maxPrefixStr} — use the next letter suffix ${expected} (e.g. ${maxPrefixStr}${expected}_your_name.sql, per the 2010b precedent); a bare duplicate of the ${maxPrefixStr}_ prefix is ambiguous in the apply glob`,
      );
      extraFamilyLetters.set(prefix, [...(extraFamilyLetters.get(prefix) ?? []), letter]);
    } else {
      assert.equal(
        letter,
        '',
        `${name}: a brand-new prefix family starts unsuffixed — use ${prefixStr}_your_name.sql and add letter suffixes only when extending the family`,
      );
    }
  }
});
