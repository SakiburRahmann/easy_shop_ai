/**
 * node:test suite for the hero variant parity contract.
 * Run: npx tsx --test src/lib/hero-variant-logic.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveHeroVariant,
  HERO_OVERLAY_SCRIM_STOPS,
  HERO_KENBURNS,
  HERO_OVERLAY_MIN_HEIGHT,
} from './hero-variant-logic';

test('resolveHeroVariant: every catalog value round-trips', () => {
  assert.equal(resolveHeroVariant('split'), 'split');
  assert.equal(resolveHeroVariant('overlay'), 'overlay');
  assert.equal(resolveHeroVariant('centered'), 'centered');
  assert.equal(resolveHeroVariant('minimal'), 'minimal');
});

test('resolveHeroVariant: unknown, schema-default, and missing values fall back to split', () => {
  // Web renders anything that is not exactly overlay/centered through the
  // stacked fallback — including the schema default 'default' and garbage.
  assert.equal(resolveHeroVariant('default'), 'split');
  assert.equal(resolveHeroVariant(undefined), 'split');
  assert.equal(resolveHeroVariant(null), 'split');
  assert.equal(resolveHeroVariant(''), 'split');
  assert.equal(resolveHeroVariant('banner'), 'split');
  assert.equal(resolveHeroVariant(42), 'split');
  assert.equal(resolveHeroVariant({}), 'split');
});

test('resolveHeroVariant: strict lowercase parity (web compares with ===)', () => {
  assert.equal(resolveHeroVariant('Overlay'), 'split');
  assert.equal(resolveHeroVariant('OVERLAY'), 'split');
  assert.equal(resolveHeroVariant('Centered'), 'split');
});

test('resolveHeroVariant: minimal does NOT take the overlay or centered path', () => {
  // Pins the web contract: minimal falls through the same stacked branch as
  // split (web has no minimal case). If mobile ever "improves" minimal into
  // a divergent layout, web and native drift apart on 2 live templates.
  const v = resolveHeroVariant('minimal');
  assert.notEqual(v, 'overlay');
  assert.notEqual(v, 'centered');
  assert.equal(v, 'minimal');
});

test('overlay scrim stops are web-verbatim (from-black/80 via-black/45 to-black/25, top→bottom)', () => {
  assert.deepEqual(HERO_OVERLAY_SCRIM_STOPS, [
    'rgba(0, 0, 0, 0.25)', // top — to-black/25
    'rgba(0, 0, 0, 0.45)', // middle — via-black/45
    'rgba(0, 0, 0, 0.80)', // bottom — from-black/80 (text zone, darkest)
  ]);
  // The darkest stop must be last (bottom) — white text lives near the bottom.
  const alphas = HERO_OVERLAY_SCRIM_STOPS.map((c) => Number(c.match(/([\d.]+)\s*\)$/)?.[1]));
  assert.ok(alphas.every((a) => Number.isFinite(a)), 'every stop must parse its alpha');
  assert.ok(alphas[2]! > alphas[0]!, 'bottom scrim must be darker than top');
});

test('ken-burns constants match web .sb-kenburns CSS exactly', () => {
  assert.equal(HERO_KENBURNS.scaleFrom, 1);
  assert.equal(HERO_KENBURNS.scaleTo, 1.07);
  assert.equal(HERO_KENBURNS.durationMs, 18_000);
});

test('overlay min-height mirrors web mobile breakpoint (min-h-[460px])', () => {
  assert.equal(HERO_OVERLAY_MIN_HEIGHT, 460);
});
