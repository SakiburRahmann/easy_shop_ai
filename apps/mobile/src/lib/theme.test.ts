import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS,
  DARK_COLORS,
  LIGHT_COLORS,
  contrastRatio,
  formatMoney,
  getThemeColors,
} from './theme';

test('mobile theme aligns primary/ink/accent with the Atelier design system (ink CTAs, AA accent)', () => {
  assert.equal(COLORS.bg, '#FAFAFA');
  assert.equal(COLORS.surface, '#FFFFFF');
  assert.equal(COLORS.ink, '#18181B');
  assert.equal(COLORS.primary, '#18181B'); // primary CTA fill = ink (reference black-button restraint)
  assert.equal(COLORS.accent, '#C8390C'); // web --color-accent (Atelier); AA as text on light surfaces
  assert.equal(DARK_COLORS.primary, '#FAFAFA'); // ink inverts cleanly in dark mode (web --color-ink dark)
  assert.equal(DARK_COLORS.accent, '#9AA5FF'); // web dark accent
  assert.equal(getThemeColors('light'), LIGHT_COLORS);
  assert.equal(getThemeColors(null), LIGHT_COLORS);
  assert.equal(getThemeColors('dark'), DARK_COLORS);
});

test('light & dark palettes satisfy WCAG 2.1 AA text contrast (>= 4.5:1)', () => {
  for (const [name, palette] of [
    ['light', LIGHT_COLORS],
    ['dark', DARK_COLORS],
  ] as const) {
    assert.ok(
      contrastRatio(palette.ink, palette.bg) >= 7,
      `${name} ink on bg contrast should be AAA >= 7`,
    );
    assert.ok(
      contrastRatio(palette.inkSoft, palette.surface) >= 4.5,
      `${name} inkSoft on surface contrast should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.inkMuted, palette.surface) >= 4.5,
      `${name} inkMuted on surface contrast should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.primaryTextOnBg, palette.primary) >= 4.5,
      `${name} primary button contrast should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.inkMuted, palette.primarySoft) >= 4.5,
      `${name} secondary text on primarySoft tint should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.success, palette.bg) >= 4.5,
      `${name} success on bg contrast should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.danger, palette.bg) >= 4.5,
      `${name} danger on bg contrast should be >= 4.5`,
    );
  }
  // Reference accent usage rules: on dark surfaces the accent carries TEXT
  // (links, active states) and must meet AA text contrast; on light surfaces
  // it is used for links/highlights per the reference template, so it must at
  // least meet the WCAG 3:1 UI-component/graphical-object bar.
  assert.ok(
    contrastRatio(DARK_COLORS.accent, DARK_COLORS.bg) >= 4.5,
    'dark accent on bg should carry text at >= 4.5',
  );
  // The light accent carries TEXT too (links, active states) — it must meet
  // full AA, not just the 3:1 UI-component bar. #C8390C measures 4.97 on bg
  // and 5.19 on surface; the old indigo measured 3.46 and failed as text.
  assert.ok(
    contrastRatio(LIGHT_COLORS.accent, LIGHT_COLORS.bg) >= 4.5,
    'light accent on bg should carry text at >= 4.5',
  );
  assert.ok(
    contrastRatio(LIGHT_COLORS.accent, LIGHT_COLORS.surface) >= 4.5,
    'light accent on surface should carry text at >= 4.5',
  );
  assert.ok(
    contrastRatio('#FFFFFF', LIGHT_COLORS.accent) >= 4.5,
    'white on accent fill should meet AA (>= 4.5)',
  );
});

test('formatMoney formats major currencies and negative amounts cleanly', () => {
  assert.equal(formatMoney(1999, 'USD'), '$19.99');
  assert.equal(formatMoney(2500, 'EUR'), '€25.00');
  assert.equal(formatMoney(50000, 'JPY'), '¥500');
  assert.equal(formatMoney(1500, 'BDT'), 'BDT 15.00');
  assert.equal(formatMoney(-450, 'USD'), '-$4.50');
  assert.equal(formatMoney(Number.NaN, 'USD'), '$0.00');
});
