import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDisplayFont, resolveDisplayFontFamily } from './storefront-typography-logic';

test('classifyDisplayFont maps every template-wave DNA typeface to its class', () => {
  // Serif voices
  assert.equal(classifyDisplayFont('Playfair Display'), 'serif');
  assert.equal(classifyDisplayFont('Cormorant Garamond'), 'serif');
  assert.equal(classifyDisplayFont('Fraunces'), 'serif');
  assert.equal(classifyDisplayFont('DM Serif Display'), 'serif');
  assert.equal(classifyDisplayFont('Instrument Serif'), 'serif');
  assert.equal(classifyDisplayFont('Libre Baskerville'), 'serif');
  assert.equal(classifyDisplayFont('Marcellus'), 'serif');
  assert.equal(classifyDisplayFont('Zilla Slab'), 'serif');
  // Mono
  assert.equal(classifyDisplayFont('IBM Plex Mono'), 'mono');
  // Condensed
  assert.equal(classifyDisplayFont('Oswald'), 'condensed');
  assert.equal(classifyDisplayFont('Barlow Condensed'), 'condensed');
  assert.equal(classifyDisplayFont('Saira Condensed'), 'condensed');
  // Rounded (incl. the 02:58-wave additions)
  assert.equal(classifyDisplayFont('Quicksand'), 'rounded');
  assert.equal(classifyDisplayFont('Fredoka'), 'rounded');
  assert.equal(classifyDisplayFont('Grandstander'), 'rounded');
  // Geometric sans (incl. wave additions Manrope + Instrument Sans)
  assert.equal(classifyDisplayFont('Space Grotesk'), 'geometric');
  assert.equal(classifyDisplayFont('Outfit'), 'geometric');
  assert.equal(classifyDisplayFont('Sora'), 'geometric');
  assert.equal(classifyDisplayFont('Manrope'), 'geometric');
  assert.equal(classifyDisplayFont('Instrument Sans'), 'geometric');
  assert.equal(classifyDisplayFont('Plus Jakarta Sans'), 'geometric');
  assert.equal(classifyDisplayFont('Archivo'), 'geometric');
  assert.equal(classifyDisplayFont('Syne'), 'geometric');
});

test('classifyDisplayFont degrades unknown, blank and non-string names to default', () => {
  assert.equal(classifyDisplayFont('Comic Sans MS'), 'default');
  assert.equal(classifyDisplayFont(''), 'default');
  assert.equal(classifyDisplayFont('   '), 'default');
  assert.equal(classifyDisplayFont(undefined), 'default');
  assert.equal(classifyDisplayFont(null), 'default');
  assert.equal(classifyDisplayFont(42), 'default');
});

test('classifyDisplayFont tolerates padded merchant input', () => {
  assert.equal(classifyDisplayFont('  Fraunces '), 'serif');
});

test('resolveDisplayFontFamily returns undefined for the default class', () => {
  // undefined = RN system font; the wrapper keeps Text styles untouched.
  assert.equal(resolveDisplayFontFamily('Not A Real Font'), undefined);
  assert.equal(resolveDisplayFontFamily(undefined), undefined);
});

test('resolveDisplayFontFamily resolves every non-default class on both platforms', () => {
  for (const font of ['Fraunces', 'IBM Plex Mono', 'Oswald', 'Fredoka', 'Manrope']) {
    const family = resolveDisplayFontFamily(font);
    assert.ok(family && family.ios.length > 0, `${font} -> ${JSON.stringify(family)}`);
    assert.ok(family && family.android.length > 0, `${font} -> ${JSON.stringify(family)}`);
  }
});

test('condensed voices resolve to a condensed family on both platforms', () => {
  // The class axis must survive resolution — Oswald losing its condensed
  // voice would collapse the promo_flash DNA into every other template.
  const family = resolveDisplayFontFamily('Oswald');
  assert.ok(family!.ios.toLowerCase().includes('condensed'));
  assert.ok(family!.android.toLowerCase().includes('condensed'));
});

test('mono voices resolve to the bundled monospace families', () => {
  // Menlo is the iOS monospace system face; Android's generic 'monospace'.
  const family = resolveDisplayFontFamily('IBM Plex Mono');
  assert.equal(family!.ios, 'Menlo');
  assert.equal(family!.android, 'monospace');
});

test('serif and geometric voices stay distinct across platforms', () => {
  // The whole point: two templates with different DNA must not collapse to
  // the same family on a device.
  const serif = resolveDisplayFontFamily('Fraunces')!;
  const geo = resolveDisplayFontFamily('Manrope')!;
  assert.notEqual(serif.ios, geo.ios);
  assert.notEqual(serif.android, geo.android);
});
