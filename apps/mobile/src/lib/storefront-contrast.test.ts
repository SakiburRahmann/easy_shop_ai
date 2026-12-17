import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WCAG_AA_NORMAL_TEXT,
  pickHeadingTone,
  pickLabelInk,
} from './storefront-contrast';
import { contrastRatio } from './theme';

/**
 * Merchant palette fixtures, exact values from the shipped template presets
 * (apps/web/src/lib/templates/presets.ts) — the same palettes the web
 * renderer was fixed against in PR #399. Light palettes ship saturated
 * 700-level accents; the dark lookbooks ship near-black primaries with light
 * metallic accents.
 */
const LIGHT_PALETTES = [
  {
    name: 'beauty-silk-salon (rose-700 accent)',
    primary: '#09090B',
    secondary: '#18181B',
    accent: '#BE123C',
    background: '#F4F4F5',
    surface: '#FFFFFF',
    text: '#09090B',
    muted: '#52525B',
  },
  {
    name: 'beauty-glow-atelier (amber-700 accent)',
    primary: '#3F2E26',
    secondary: '#7C5D4E',
    accent: '#B45309',
    background: '#FBF8F4',
    surface: '#FFFFFF',
    text: '#29201B',
    muted: '#786B63',
  },
  {
    name: 'default apply-template palette',
    primary: '#1F2937',
    secondary: '#1F2937',
    accent: '#2563EB',
    background: '#FAF9F6',
    surface: '#FFFFFF',
    text: '#111827',
    muted: '#6B7280',
  },
  {
    name: 'kids-paper-play (custom computed dark accent)',
    primary: '#E5735F',
    secondary: '#8A5A44',
    accent: '#C33820',
    background: '#FFF9F2',
    surface: '#FFFFFF',
    text: '#3E2E24',
    muted: '#7A6A5E',
  },
  {
    name: 'light palette with mid-tone primary (heading-tone fallback case)',
    primary: '#717FE0',
    secondary: '#1F2937',
    accent: '#717FE0',
    background: '#FAF9F6',
    surface: '#FFFFFF',
    text: '#111827',
    muted: '#6B7280',
  },
];

const DARK_PALETTES = [
  {
    name: 'fashion-maison-noir (champagne gold accent)',
    primary: '#141414',
    secondary: '#2A2A28',
    accent: '#C9A96A',
    background: '#131313',
    surface: '#1D1D1B',
    text: '#F5F1E8',
    muted: '#A39E93',
  },
  {
    name: 'food-night-market (amber metallic accent)',
    primary: '#101418',
    secondary: '#1F262D',
    accent: '#E8A33D',
    background: '#101418',
    surface: '#1A2026',
    text: '#F2EDE4',
    muted: '#9AA5AE',
  },
  {
    name: 'auto-heritage-motorworks (brass accent)',
    primary: '#101511',
    secondary: '#1C2620',
    accent: '#B7A15C',
    background: '#101511',
    surface: '#18211B',
    text: '#EFE9DA',
    muted: '#9AA69D',
  },
];

const ALL_PALETTES = [...LIGHT_PALETTES, ...DARK_PALETTES];

// App inks the renderer falls back to (apps/mobile/src/lib/theme.ts).
const APP_INK = '#18181B';
const WHITE_INK = '#FFFFFF';

test('pickLabelInk keeps the preferred ink when it already passes AA', () => {
  // CTA sites prefer white; white passes on every preset primary that is a
  // dark ink fill.
  assert.equal(
    pickLabelInk('#09090B', WHITE_INK, APP_INK),
    WHITE_INK,
    'white on near-black primary should stay white',
  );
  assert.equal(
    pickLabelInk('#1F2937', WHITE_INK, APP_INK),
    WHITE_INK,
    'white on default apply-template primary should stay white',
  );
  // Eyebrow pill prefers the app dark ink; it passes on light metallic
  // accents (the dark lookbook class).
  assert.equal(
    pickLabelInk('#C9A96A', APP_INK, WHITE_INK),
    APP_INK,
    'app ink on champagne gold accent should stay ink',
  );
});

test('pickLabelInk falls back when the preferred ink fails AA on real presets', () => {
  // White label on metallic lookbook primaries was the web #399 bug class.
  assert.equal(
    pickLabelInk('#C9A96A', WHITE_INK, APP_INK),
    APP_INK,
    'CTA white on champagne gold primary must fall back to dark ink',
  );
  assert.equal(
    pickLabelInk('#E8A33D', WHITE_INK, APP_INK),
    APP_INK,
    'CTA white on amber metallic primary must fall back to dark ink',
  );
  // Eyebrow ink on saturated 700-level accents was 2.82-3.53:1.
  assert.equal(
    pickLabelInk('#BE123C', APP_INK, WHITE_INK),
    WHITE_INK,
    'eyebrow ink on rose-700 accent must fall back to white',
  );
  assert.equal(
    pickLabelInk('#B45309', APP_INK, WHITE_INK),
    WHITE_INK,
    'eyebrow ink on amber-700 accent must fall back to white',
  );
  assert.equal(
    pickLabelInk('#2563EB', APP_INK, WHITE_INK),
    WHITE_INK,
    'eyebrow ink on the default apply-template accent must fall back to white',
  );
});

test('pickLabelInk returns the higher-contrast ink when neither passes AA', () => {
  // A pathological mid-gray background where both inks miss 4.5:1 must still
  // resolve deterministically to the more readable ink.
  const bg = '#7A7A7A';
  const white = contrastRatio(WHITE_INK, bg);
  const ink = contrastRatio(APP_INK, bg);
  assert.ok(white < WCAG_AA_NORMAL_TEXT && ink < WCAG_AA_NORMAL_TEXT);
  const expected = ink > white ? APP_INK : WHITE_INK;
  assert.equal(pickLabelInk(bg, WHITE_INK, APP_INK), expected);
});

test('every label site passes AA >= 4.5 with the derived ink on every fixture palette', () => {
  for (const palette of ALL_PALETTES) {
    const ctaInk = pickLabelInk(palette.primary, WHITE_INK, APP_INK);
    assert.ok(
      contrastRatio(ctaInk, palette.primary) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: CTA label ink ${ctaInk} on primary ${palette.primary} must pass AA`,
    );
    const eyebrowInk = pickLabelInk(palette.accent, APP_INK, WHITE_INK);
    assert.ok(
      contrastRatio(eyebrowInk, palette.accent) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: eyebrow ink ${eyebrowInk} on accent ${palette.accent} must pass AA`,
    );
    const announcementInk = pickLabelInk(palette.primary, WHITE_INK, APP_INK);
    assert.ok(
      contrastRatio(announcementInk, palette.primary) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: announcement ink ${announcementInk} on primary ${palette.primary} must pass AA`,
    );
  }
});

test('pickHeadingTone keeps brand primary when it reads on both canvases', () => {
  // Light palettes: dark primary on light background+surface.
  assert.equal(
    pickHeadingTone('#09090B', '#09090B', '#F4F4F5', '#FFFFFF'),
    '#09090B',
  );
  // Dark lookbooks: light text tone stays the fallback choice because the
  // near-black primary cannot read on the dark canvases.
  assert.equal(
    pickHeadingTone('#141414', '#F5F1E8', '#131313', '#1D1D1B'),
    '#F5F1E8',
    'maison-noir stats must fall back to palette text',
  );
});

test('stat value + derived heading tone pass AA on both canvases for every fixture', () => {
  for (const palette of ALL_PALETTES) {
    const tone = pickHeadingTone(
      palette.primary,
      palette.text,
      palette.background,
      palette.surface,
    );
    assert.ok(
      contrastRatio(tone, palette.background) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: heading tone ${tone} on background ${palette.background} must pass AA`,
    );
    assert.ok(
      contrastRatio(tone, palette.surface) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: heading tone ${tone} on surface ${palette.surface} must pass AA`,
    );
  }
});

test('palette body copy (muted) passes AA on the merchant surface for every fixture', () => {
  for (const palette of ALL_PALETTES) {
    assert.ok(
      contrastRatio(palette.muted, palette.surface) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: muted ${palette.muted} on surface ${palette.surface} must pass AA`,
    );
    assert.ok(
      contrastRatio(palette.text, palette.background) >= WCAG_AA_NORMAL_TEXT,
      `${palette.name}: text ${palette.text} on background ${palette.background} must pass AA`,
    );
  }
});

test('WCAG_AA_NORMAL_TEXT exports the AA floor', () => {
  assert.equal(WCAG_AA_NORMAL_TEXT, 4.5);
});
