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

test('mobile theme aligns primary/ink/bg with DESIGN_LANGUAGE.md Ink & Teal tokens', () => {
  assert.equal(COLORS.bg, '#FAFAFA');
  assert.equal(COLORS.surface, '#FFFFFF');
  assert.equal(COLORS.ink, '#18181B');
  assert.equal(COLORS.primary, '#0F766E');
  assert.equal(COLORS.accent, '#18181B');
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
      contrastRatio(palette.success, palette.bg) >= 4.5,
      `${name} success on bg contrast should be >= 4.5`,
    );
    assert.ok(
      contrastRatio(palette.danger, palette.bg) >= 4.5,
      `${name} danger on bg contrast should be >= 4.5`,
    );
  }
});

test('formatMoney formats major currencies and negative amounts cleanly', () => {
  assert.equal(formatMoney(1999, 'USD'), '$19.99');
  assert.equal(formatMoney(2500, 'EUR'), '€25.00');
  assert.equal(formatMoney(50000, 'JPY'), '¥500');
  assert.equal(formatMoney(1500, 'BDT'), 'BDT 15.00');
  assert.equal(formatMoney(-450, 'USD'), '-$4.50');
  assert.equal(formatMoney(Number.NaN, 'USD'), '$0.00');
});
