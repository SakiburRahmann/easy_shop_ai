/**
 * Storefront typography parity (mobile lane, 2026-12-28 template-wave cycle).
 *
 * Web storefronts render each template's DNA typography
 * (`ast.theme.typography.displayFont`, Google-Fonts-loaded in
 * StorefrontRenderer). The mobile AST renderer consumed only the palette, so
 * every template — including the 8-family expansion wave — looked identical
 * on mobile: 48 templates, one typeface. DNA that never reaches the shopper
 * is not DNA.
 *
 * Native apps cannot resolve arbitrary Google-Fonts names (unlike a browser
 * CSS stack), so instead of shipping 23 font binaries we classify each DNA
 * typeface into a typographic CLASS and map the class to a bundled
 * cross-platform family. The visual axis the template chose — serif,
 * condensed, mono, rounded, geometric — survives on mobile with zero new
 * native dependencies and zero network fetches; unknown or absent names
 * degrade to the platform default (never a crash, never a broken font name).
 */

export type StorefrontFontClass =
  | 'serif'
  | 'mono'
  | 'condensed'
  | 'rounded'
  | 'geometric'
  | 'default';

/** Every displayFont the template catalog can emit (both waves, verbatim). */
const FONT_CLASS_BY_NAME: Record<string, StorefrontFontClass> = {
  // Serif display voices
  'Cormorant Garamond': 'serif',
  'DM Serif Display': 'serif',
  Fraunces: 'serif',
  'Instrument Serif': 'serif',
  'Libre Baskerville': 'serif',
  Marcellus: 'serif',
  'Playfair Display': 'serif',
  'Zilla Slab': 'serif',
  // Monospace
  'IBM Plex Mono': 'mono',
  // Condensed impact voices
  'Barlow Condensed': 'condensed',
  Oswald: 'condensed',
  'Saira Condensed': 'condensed',
  // Rounded / friendly voices
  Quicksand: 'rounded',
  Fredoka: 'rounded',
  Grandstander: 'rounded',
  // Geometric sans voices
  'Space Grotesk': 'geometric',
  Outfit: 'geometric',
  Sora: 'geometric',
  Manrope: 'geometric',
  'Instrument Sans': 'geometric',
  'Plus Jakarta Sans': 'geometric',
  Archivo: 'geometric',
  Syne: 'geometric',
};

/**
 * Bundled per-class families, chosen so the class reads correctly on BOTH
 * platforms: Georgia/Menlo/Avenir Next/AvenirNextCondensed ship with iOS;
 * Android's generic families map to its Roboto/Noto variants.
 */
const FAMILY_BY_CLASS: Record<
  Exclude<StorefrontFontClass, 'default'>,
  { ios: string; android: string }
> = {
  serif: { ios: 'Georgia', android: 'serif' },
  mono: { ios: 'Menlo', android: 'monospace' },
  condensed: { ios: 'AvenirNextCondensed-Medium', android: 'sans-serif-condensed' },
  rounded: { ios: 'Avenir Next', android: 'sans-serif-medium' },
  geometric: { ios: 'Avenir Next', android: 'sans-serif' },
};

/**
 * Classify a template's displayFont. Unknown, empty, or non-string names are
 * honest defaults — merchants typing a font name into a custom theme must
 * never get a broken native font (RN silently drops unknown families, but we
 * return 'default' so callers can reason about it in tests).
 */
export function classifyDisplayFont(font: unknown): StorefrontFontClass {
  if (typeof font !== 'string') return 'default';
  return FONT_CLASS_BY_NAME[font.trim()] ?? 'default';
}

/**
 * Resolve the displayFont to a concrete `fontFamily` value for the current
 * platform, or `undefined` for the default class (RN's system font). Safe to
 * spread into any Text style array — undefined keys are ignored by RN.
 */
export interface DisplayFontFamily {
  ios: string;
  android: string;
}

/**
 * Resolve the displayFont to per-platform bundled families, or `undefined`
 * for the default class (the RN system font). Pure and node-safe (no
 * react-native imports) so lib tests can pin the DNA mapping — the RN-bound
 * wrapper in `storefront-typography.ts` picks the platform value.
 */
export function resolveDisplayFontFamily(font: unknown): DisplayFontFamily | undefined {
  const cls = classifyDisplayFont(font);
  if (cls === 'default') return undefined;
  return FAMILY_BY_CLASS[cls];
}
