import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// ---------------------------------------------------------------------------
// Wrangler.toml <-> limiters.ts config sync.
//
// Every rate-limit bucket in src/middleware/limiters.ts must declare a
// bindingEnvKey that exists in apps/api/wrangler.toml with the SAME limit
// and period, and namespace_ids must stay unique. This is a config-drift
// regression guard: the discount-validate bucket shipped in-memory + DO
// only for a day because nothing asserted the pairing (found 2026-12-06,
// fixed with the RATE_LIMITER_DISCOUNT binding).
//
// The test parses the two SOURCES rather than importing runtime objects so
// it also catches a bucket that was added to wrangler.toml but never wired,
// or a bindingEnvKey typo that TypeScript would happily accept as a string.
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url));
const WRANGLER_PATH = join(HERE, '..', '..', 'wrangler.toml');

interface Binding {
  name: string;
  namespaceId: string;
  limit: number;
  period: number;
}

function parseBindings(toml: string): Binding[] {
  const bindings: Binding[] = [];
  const re = /\[\[unsafe\.bindings\]\]\s*\nname\s*=\s*"([^"]+)"\s*\ntype\s*=\s*"ratelimit"\s*\nnamespace_id\s*=\s*"(\d+)"\s*\nsimple\s*=\s*\{\s*limit\s*=\s*(\d+),\s*period\s*=\s*(\d+)\s*\}/g;
  for (const m of toml.matchAll(re)) {
    bindings.push({ name: m[1]!, namespaceId: m[2]!, limit: Number(m[3]), period: Number(m[4]) });
  }
  return bindings;
}

function parseLimiterSource(source: string): { bucket: string; bindingEnvKey: string; max: number; windowMs: number }[] {
  const limiters: { bucket: string; bindingEnvKey: string; max: number; windowMs: number }[] = [];
  const re = /createRateLimiter\(\{([\s\S]*?)\}\);/g;
  for (const m of source.matchAll(re)) {
    const body = m[1]!;
    const get = (key: string): string | null => {
      const km = body.match(new RegExp(`${key}:\\s*'([^']+)'`));
      return km ? km[1]! : null;
    };
    const num = (key: string): number | null => {
      const nm = body.match(new RegExp(`${key}:\\s*(\\d+(?:_\\d+)*)`));
      return nm ? Number(nm[1]!.replace(/_/g, '')) : null;
    };
    const bucket = get('bucket');
    if (!bucket) continue;
    limiters.push({
      bucket,
      bindingEnvKey: get('bindingEnvKey') ?? '',
      max: num('max') ?? 0,
      windowMs: num('windowMs') ?? 0,
    });
  }
  return limiters;
}

test('every rate-limit bucket declares a wrangler ratelimit binding with matching limits', () => {
  const toml = readFileSync(WRANGLER_PATH, 'utf-8');
  const bindings = parseBindings(toml);
  const limiters = parseLimiterSource(readFileSync(join(HERE, 'limiters.ts'), 'utf-8'));

  assert.ok(limiters.length >= 6, `expected the full bucket set, found ${limiters.length}`);
  assert.ok(bindings.length >= 6, `expected the full binding set, found ${bindings.length}`);

  // every limiter must have a bindingEnvKey (no in-memory-only buckets)
  const missing = limiters.filter((l) => !l.bindingEnvKey);
  assert.deepEqual(
    missing.map((l) => l.bucket),
    [],
    'buckets without bindingEnvKey lose the edge-wide gate — add a binding + bindingEnvKey'
  );

  const byName = new Map(bindings.map((b) => [b.name, b]));
  for (const l of limiters) {
    const b = byName.get(l.bindingEnvKey);
    assert.ok(b, `binding '${l.bindingEnvKey}' for bucket '${l.bucket}' is missing in wrangler.toml`);
    assert.equal(b!.limit, l.max, `bucket '${l.bucket}': wrangler limit ${b!.limit} != in-memory max ${l.max}`);
    assert.equal(b!.period * 1000, l.windowMs, `bucket '${l.bucket}': wrangler period ${b!.period}s != windowMs ${l.windowMs}`);
  }

  // the discount-validate regression this test class prevents
  const discount = limiters.find((l) => l.bucket === 'discount-validate');
  assert.ok(discount, 'discount-validate bucket must exist');
  assert.equal(discount.bindingEnvKey, 'RATE_LIMITER_DISCOUNT');
  assert.ok(byName.has('RATE_LIMITER_DISCOUNT'), 'RATE_LIMITER_DISCOUNT binding must exist in wrangler.toml');
});

test('ratelimit binding namespace_ids are unique', () => {
  const toml = readFileSync(WRANGLER_PATH, 'utf-8');
  const ids = parseBindings(toml).map((b) => b.namespaceId);
  assert.equal(new Set(ids).size, ids.length, 'duplicate namespace_id would fuse two buckets');
});
