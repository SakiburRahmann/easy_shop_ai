/**
 * WCAG 2.1 label-ink and heading-tone derivation for merchant storefront
 * themes (mobile parity with web `apps/web/src/lib/color-contrast.ts`).
 *
 * The AST storefront renderer paints labels and CTAs on colors that sellers
 * configure per store (`ast.theme.palette`). Hardcoded label inks break there:
 * white fails on light metallic primaries (dark lookbook gold = 2.24:1) and
 * the app's dark ink fails on saturated accents (rose-700 = 2.82:1). The
 * helpers below pick, for every merchant color, an ink that passes the WCAG
 * AA normal-text floor (4.5:1), preferring the site's existing ink choice so
 * palettes that already worked render byte-identically.
 */

import { contrastRatio } from './theme';

/** WCAG 2.1 minimum contrast ratio for normal-size text (AA). */
export const WCAG_AA_NORMAL_TEXT = 4.5;

/**
 * Pick a readable label ink for text sitting on `bg`.
 *
 * Returns `preferred` when it passes AA against `bg`; otherwise `fallback`
 * when it passes; otherwise the ink with the higher contrast ratio (ties
 * resolve to `preferred`) so a label is never silently swapped for a worse
 * one. Callers keep their current ink as `preferred` to avoid visual churn
 * on palettes that already pass.
 */
export function pickLabelInk(bg: string, preferred: string, fallback: string): string {
  const preferredRatio = contrastRatio(preferred, bg);
  if (preferredRatio >= WCAG_AA_NORMAL_TEXT) return preferred;
  const fallbackRatio = contrastRatio(fallback, bg);
  if (fallbackRatio >= WCAG_AA_NORMAL_TEXT) return fallback;
  return fallbackRatio > preferredRatio ? fallback : preferred;
}

/**
 * Heading/stat tone for a storefront palette: the brand `primary` when it
 * reads against both the page background and card surfaces, else the palette
 * `text` color (which every preset must provide with an AA floor). Mirrors
 * the web renderer's `pickHeadingTone` so both surfaces agree on dark
 * lookbook templates where `primary` nearly equals the canvas.
 */
export function pickHeadingTone(
  primary: string,
  text: string,
  background: string,
  surface: string
): string {
  const primaryReads =
    contrastRatio(primary, background) >= WCAG_AA_NORMAL_TEXT &&
    contrastRatio(primary, surface) >= WCAG_AA_NORMAL_TEXT;
  return primaryReads ? primary : text;
}
