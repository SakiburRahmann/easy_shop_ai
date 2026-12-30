import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Atelier palette contrast contract (WCAG 2.1 AA).
 *
 * Parses the token values straight out of `globals.css` so the assertions track
 * the design system, not a copy of it. Two modes are pinned:
 *
 * - light (`@theme` + `:root`): the shipped marketplace palette.
 * - dark (`.dark`): the prepared dark palette, including the brightened ember
 *   pair - the light-mode ember (#c8390c) tops out at 3.2-3.7:1 as text on the
 *   dark surfaces, below the 4.5:1 text bar, so `.dark` re-declares ember as
 *   #e85a2a and ember-strong as #f07b4e (same hue, AA on every dark surface).
 *
 * Thresholds: 4.5:1 for normal-size text, 3.0:1 for large display text and
 * non-text UI (icons, focus rings, borders). Pairs marked "large-only" are
 * reserved for display sizes in usage and pinned at 3.0.
 */

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

function block(re: RegExp): string {
  const m = css.match(re);
  assert.ok(m, 'expected CSS block not found');
  return m[1] ?? '';
}

const themeBlock = block(/@theme \{([\s\S]*?)\n\}/);
const rootBlock = block(/:root \{([\s\S]*?)\n\}/);
const darkBlock = block(/^\.dark \{([\s\S]*?)\n\}/m);

function tokens(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of src.matchAll(/(--[a-zA-Z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    const key = entry[1] as string;
    const val = entry[2] as string;
    out[key] = val;
  }
  return out;
}

const theme = tokens(themeBlock);
const root = tokens(rootBlock);
const dark = tokens(darkBlock);

function color(key: string): string {
  const v = theme[key] ?? root[key];
  assert.ok(v, `token ${key} missing from @theme/:root`);
  return v;
}

function darkColor(key: string): string {
  const v = dark[key] ?? theme[key] ?? root[key];
  assert.ok(v, `dark token ${key} missing`);
  return v;
}

function srgbToLin(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
}

function contrast(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function assertAA(fg: string | undefined, bg: string | undefined, min: number, label: string): void {
  assert.ok(fg && bg, `${label}: missing token`);
  const r = contrast(fg, bg);
  assert.ok(r >= min, `${label}: ${fg} on ${bg} = ${r.toFixed(2)}:1, needs ${min}:1`);
}

test('light palette: body and secondary text pass AA on paper and mist', () => {
  for (const bg of ['--color-paper', '--color-mist']) {
    const bgv = color(bg);
    assertAA(color('--color-ink'), bgv, 4.5, `ink on ${bg}`);
    assertAA(color('--color-ink-soft'), bgv, 4.5, `ink-soft on ${bg}`);
    assertAA(color('--color-muted'), bgv, 4.5, `muted on ${bg}`);
    assertAA(color('--color-clay'), bgv, 4.5, `clay on ${bg}`);
    assertAA(color('--color-ember-strong'), bgv, 4.5, `ember-strong on ${bg}`);
  }
});

test('light palette: ember text contract (AA on paper, large-display-only on mist)', () => {
  assertAA(color('--color-ember'), color('--color-paper'), 4.5, 'ember on paper');
  // Ember on the warm page backgrounds reaches 4.45:1 - reserved for display
  // sizes (hero em accents, stat numerals >= 24px) where 3:1 applies.
  assertAA(color('--color-ember'), color('--color-mist'), 3.0, 'ember on mist (large-only)');
  assertAA(color('--color-ember'), root['--background'], 3.0, 'ember on page background (large-only)');
});

test('light palette: ink/ember button fills hold white and paper text', () => {
  const paper = color('--color-paper');
  for (const fill of ['--color-ember', '--color-ember-strong', '--color-ink', '--color-pine']) {
    assertAA('#ffffff', color(fill), 4.5, `white on ${fill}`);
    assertAA(paper, color(fill), 4.5, `paper on ${fill}`);
  }
});

test('dark palette: brightened ember pair exists and passes AA on every dark surface', () => {
  // Guard the override itself - a regression that drops it strands the
  // light-mode ember on soot at 3.2-3.7:1.
  assert.equal(dark['--color-ember'], '#e85a2a');
  assert.equal(dark['--color-ember-strong'], '#f07b4e');

  const surfaces = [
    ['background', dark['--background']],
    ['surface', dark['--es-surface']],
    ['surface-muted', dark['--es-surface-muted']],
  ];
  for (const [name, bg] of surfaces) {
    assert.ok(bg, `dark surface ${name} missing`);
    assertAA(darkColor('--color-ember'), bg, 4.5, `dark ember on ${name}`);
    assertAA(darkColor('--color-ember-strong'), bg, 4.5, `dark ember-strong on ${name}`);
    assertAA(dark['--foreground'], bg, 4.5, `dark foreground on ${name}`);
    assertAA(darkColor('--color-ink'), bg, 4.5, `dark ink on ${name}`);
    assertAA(darkColor('--color-muted'), bg, 4.5, `dark muted on ${name}`);
    assertAA(darkColor('--color-butter'), bg, 4.5, `butter accent on dark ${name}`);
  }
});

test('dark palette: buttons keep AA with the flipped paper value on ember fills', () => {
  const paperDark = dark['--color-paper'];
  assert.ok(paperDark, 'dark paper override missing');
  assertAA(paperDark, dark['--color-ember'], 4.5, 'dark paper on dark ember');
  assertAA(paperDark, dark['--color-ember-strong'], 4.5, 'dark paper on dark ember-strong');
  // The light-mode button contract stays intact too.
  assertAA(color('--color-paper'), color('--color-ember'), 4.5, 'light paper on light ember');
});

test('dark palette: clay stays an icon/UI tone (3:1), mist/paper flips keep body text AA', () => {
  assertAA(color('--color-clay'), dark['--background'], 3.0, 'clay on dark background (UI)');
  assertAA(dark['--foreground'], darkColor('--color-paper'), 4.5, 'dark foreground on dark paper');
  assertAA(dark['--foreground'], darkColor('--color-mist'), 4.5, 'dark foreground on dark mist');
});

test('placeholder tones (surfaceToneFor list) hold white text in both modes', () => {
  // Must stay in sync with apps/web/src/lib/utils.ts surfaceToneFor tones.
  // Static deep tones only - ink/pine flip to light under .dark and would
  // strand white text.
  for (const tone of ['bg-moss', 'bg-clay', 'bg-zinc-800', 'bg-zinc-900']) {
    const key = '--color-' + tone.replace('bg-', '');
    const v = theme[key];
    assert.ok(v, `tone token ${key} missing`);
    assertAA('#ffffff', v, 4.5, `white on ${tone}`);
  }
});

// ---------------------------------------------------------------------------
// Seller zinc slice 1 (DES-02 seller-half): the seller module used to render
// hardcoded bg-white + zinc-ramp utilities that do not flip under .dark. The
// shell/dashboard entry set (SellerStudioShell, CreateStoreWizard,
// ProductsTable, app/seller/page, SellerOverviewPanel) now maps onto the
// semantic tokens - bg-paper/ink/ink-soft/muted/line/line-strong/mist - with
// light-mode appearance preserved. These tests pin the adoption and the
// contrast of the adopted pairs in BOTH modes.
// ---------------------------------------------------------------------------

const SLICE1_FILES = [
  '../components/seller/SellerStudioShell.tsx',
  '../components/seller/CreateStoreWizard.tsx',
  '../components/seller/ProductsTable.tsx',
  '../app/seller/page.tsx',
  '../components/seller/SellerOverviewPanel.tsx',
];

// Surviving static-dark exceptions from the zinc census plan: pine-rail and
// pine-drawer overlays (pine is a static deep fill), static deep chips
// (bg-zinc-800/900 with white text - white AA pinned above), and the
// image-overlay preview button that must stay white over arbitrary imagery.
const SLICE1_KEEP_CONTEXTS = [
  /-(white|zinc-800|zinc-900)\//, // alpha overlays on static fills
  /text-white\b/, // rail/drawer labels on static pine
  /bg-white text-pine\b/, // badge pill on the static pine rail
  /hover:bg-zinc-800\b/, // pine-drawer close-button cluster
  /bg-zinc-800\b/, // static deep fills (surfaceToneFor contract)
  /bg-zinc-900\b/, // static dark chips (mobile active tab, empty-state, index)
];

test('seller zinc slice 1: entry-set files carry no mode-blind zinc/bg-white utilities', () => {
  // Any bg-white / zinc text or border outside the declared static contexts
  // would silently stop flipping under .dark - the exact defect this slice
  // closes. line-strong/zinc-300-class RESTING icons are decorative (hover
  // brings ink) and are exempt from the 4.5 bar, but still must be tokens.
  const forbidden =
    /(?<![\w-])(?:bg-white|text-zinc-\d{2,3}|border-zinc-\d{2,3})(?:\/\d+)?(?![\w-])/g;
  for (const rel of SLICE1_FILES) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (SLICE1_KEEP_CONTEXTS.some((k) => k.test(line))) return;
      const hits = line.match(forbidden);
      assert.ok(
        !hits,
        `${rel}:${i + 1} still hardcodes ${hits?.join(', ')} outside the static contexts`,
      );
    });
  }
});

test('seller zinc slice 1: line/line-strong tokens exist in both modes (border + resting-icon map)', () => {
  for (const key of ['--color-line', '--color-line-strong']) {
    assert.ok(color(key), `${key} missing in light`);
    assert.ok(darkColor(key), `${key} missing in dark`);
  }
});

test('seller zinc slice 1: adopted text pairs pass AA on dark paper and dark mist', () => {
  // Light-mode AA for ink/ink-soft/muted on paper/mist is pinned above; this
  // pins the dark flips the slice's mapping now reaches.
  for (const bg of ['--color-paper', '--color-mist']) {
    const bgv = darkColor(bg);
    assertAA(darkColor('--color-ink'), bgv, 4.5, `dark ink on dark ${bg}`);
    assertAA(darkColor('--color-ink-soft'), bgv, 4.5, `dark ink-soft on dark ${bg}`);
    assertAA(darkColor('--color-muted'), bgv, 4.5, `dark muted on dark ${bg}`);
  }
});
