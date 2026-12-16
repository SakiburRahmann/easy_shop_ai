import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AGENCY_TEMPLATES } from './templates/presets';
import { STUDIO_THEME_PRESETS } from './editor-history';
import {
  accentLabelNeedsDarkInk,
  contrastRatio,
  pickHeadingTone,
  relativeLuminance,
  WCAG_AA_NORMAL_TEXT,
} from './color-contrast';

const WHITE = '#FFFFFF';

interface PresetPalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
}

/** Every palette must present readable text and CTAs at the WCAG AA floor. */
function assertAccessiblePalette(palette: PresetPalette): void {
  const id = `${palette.background}/${palette.primary}`;
  // Body copy and muted meta text on both canvases.
  assert.ok(
    contrastRatio(palette.text, palette.background) >= WCAG_AA_NORMAL_TEXT,
    `text/background below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
  assert.ok(
    contrastRatio(palette.text, palette.surface) >= WCAG_AA_NORMAL_TEXT,
    `text/surface below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
  assert.ok(
    contrastRatio(palette.muted, palette.background) >= WCAG_AA_NORMAL_TEXT,
    `muted/background below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
  assert.ok(
    contrastRatio(palette.muted, palette.surface) >= WCAG_AA_NORMAL_TEXT,
    `muted/surface below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );

  // Accent CTAs render a white label unless the accent is a light metallic on
  // a dark lookbook, where the renderer swaps to the dark background ink.
  // Accent as link/price text must always read on both canvases.
  const whiteReadsOnAccent = contrastRatio(WHITE, palette.accent) >= WCAG_AA_NORMAL_TEXT;
  const darkInkFallback = accentLabelNeedsDarkInk(palette.accent);
  assert.ok(
    whiteReadsOnAccent ||
      (darkInkFallback &&
        contrastRatio(palette.background, palette.accent) >= WCAG_AA_NORMAL_TEXT),
    `accent CTA label unreadable (white fails and no dark-ink fallback) for ${id}`
  );
  assert.ok(
    contrastRatio(palette.accent, palette.background) >= WCAG_AA_NORMAL_TEXT,
    `accent/background below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
  assert.ok(
    contrastRatio(palette.accent, palette.surface) >= WCAG_AA_NORMAL_TEXT,
    `accent/surface below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );

  // A readable heading tone must exist on both canvases (dark templates rely
  // on the palette text via pickHeadingTone).
  const tone = pickHeadingTone(palette.primary, palette.text, palette.background, palette.surface);
  assert.ok(
    contrastRatio(tone, palette.background) >= WCAG_AA_NORMAL_TEXT,
    `heading tone/background below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
  assert.ok(
    contrastRatio(tone, palette.surface) >= WCAG_AA_NORMAL_TEXT,
    `heading tone/surface below ${WCAG_AA_NORMAL_TEXT} for ${id}`
  );
}

describe('color-contrast helpers', () => {
  it('computes the WCAG reference values', () => {
    assert.equal(relativeLuminance('#000000'), 0);
    assert.equal(relativeLuminance('#FFFFFF'), 1);
    assert.ok(Math.abs(contrastRatio('#000000', '#FFFFFF') - 21) < 0.01);
  });

  it('rejects malformed colors instead of returning NaN', () => {
    assert.throws(() => relativeLuminance('not-a-color'));
  });

  it('pickHeadingTone keeps the brand primary when it reads on both canvases', () => {
    assert.equal(
      pickHeadingTone('#111111', '#333333', '#FFFFFF', '#FAFAFA'),
      '#111111'
    );
  });

  it('pickHeadingTone falls back to palette text when primary vanishes on dark backgrounds', () => {
    assert.equal(
      pickHeadingTone('#131313', '#F5F1E8', '#131313', '#1D1D1B'),
      '#F5F1E8'
    );
  });

  it('accentLabelNeedsDarkInk flags light metallic accents only', () => {
    assert.equal(accentLabelNeedsDarkInk('#C9A96A'), true);
    assert.equal(accentLabelNeedsDarkInk('#B45309'), false);
  });
});

describe('storefront preset catalog accessibility (WCAG AA)', () => {
  it('every agency template passes the contrast floors', () => {
    assert.ok(AGENCY_TEMPLATES.length >= 39, 'catalog must stay complete');
    for (const template of AGENCY_TEMPLATES) {
      assertAccessiblePalette(template.theme.palette);
    }
  });

  it('every studio theme preset passes the contrast floors', () => {
    assert.ok(STUDIO_THEME_PRESETS.length >= 5, 'studio presets must stay complete');
    for (const preset of STUDIO_THEME_PRESETS) {
      assertAccessiblePalette(preset.palette);
    }
  });
});
