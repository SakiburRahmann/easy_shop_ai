import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CONSENT_STORAGE_KEY,
  analyticsAllowed,
  readConsent,
  writeConsent,
} from './consent';

/** Minimal Storage stub (node has no localStorage) — same pattern as compare-storage.test.ts. */
function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, v); },
  } as Storage;
}

test('readConsent: undecided is the default everywhere (fail-closed class)', () => {
  assert.equal(readConsent(null), null, 'no storage (SSR/private mode) = undecided');
  assert.equal(readConsent(fakeStorage()), null, 'fresh profile = undecided');
  const junk = fakeStorage();
  junk.setItem(CONSENT_STORAGE_KEY, 'sure-whatever');
  assert.equal(readConsent(junk), null, 'junk value = undecided, never coerced to granted');
  junk.setItem(CONSENT_STORAGE_KEY, 'GRANTED');
  assert.equal(readConsent(junk), null, 'case-mangled value = undecided (only exact tokens persist)');
});

test('readConsent: both explicit choices round-trip', () => {
  const s = fakeStorage();
  writeConsent('granted', s);
  assert.equal(readConsent(s), 'granted');
  writeConsent('denied', s);
  assert.equal(readConsent(s), 'denied', 'a later explicit choice overwrites');
  assert.equal(s.getItem(CONSENT_STORAGE_KEY), 'denied');
});

test('writeConsent: no storage = no-op (still undecided, banner re-asks)', () => {
  assert.doesNotThrow(() => writeConsent('granted', null));
  assert.equal(readConsent(null), null);
});

test('analyticsAllowed: only a persisted granted allows events', () => {
  assert.equal(analyticsAllowed(null), false, 'no storage = no analytics');
  assert.equal(analyticsAllowed(fakeStorage()), false, 'undecided = no analytics');
  const denied = fakeStorage();
  writeConsent('denied', denied);
  assert.equal(analyticsAllowed(denied), false, 'denied = no analytics at all');
  const granted = fakeStorage();
  writeConsent('granted', granted);
  assert.equal(analyticsAllowed(granted), true, 'explicit granted = analytics allowed');
});

test('CONTRACT: trackStorefrontEvent gates on analyticsAllowed BEFORE the apiPost sink', () => {
  const src = readFileSync(
    fileURLToPath(new URL('./storefront-analytics.ts', import.meta.url)),
    'utf8',
  );
  const gate = src.indexOf('if (!analyticsAllowed()) return;');
  const sink = src.indexOf('apiPost(');
  assert.ok(gate !== -1, 'consent gate must exist in trackStorefrontEvent');
  assert.ok(sink !== -1, 'apiPost sink must exist');
  assert.ok(gate < sink, 'the consent gate must precede the network sink (fail-closed order)');
});
