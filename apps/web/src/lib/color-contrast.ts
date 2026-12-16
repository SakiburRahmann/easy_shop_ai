/**
 * WCAG 2.1 relative-luminance and contrast helpers for storefront themes.
 *
 * Per-tenant preset palettes carry a `primary` that doubles as a CTA
 * background (white label text) and a heading/eyebrow/link text tone. Dark
 * templates (dark background) break the second use — `primary` nearly equals
 * `background`, so primary-colored headings are invisible. `pickHeadingTone`
 * derives a contrast-safe tone: keep the brand primary when it passes the
 * WCAG AA normal-text floor against BOTH canvas tones, else fall back to the
 * palette text color.
 */

export const WCAG_AA_NORMAL_TEXT = 4.5;

/** sRGB 8-bit channel to linear intensity per WCAG 2.1 definition. */
function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 relative luminance of a #rrggbb string (case-insensitive). */
export function relativeLuminance(hex: string): number {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match || !match[1]) throw new Error(`invalid hex color: ${hex}`);
  const raw: string = match[1];
  const channels = [0, 2, 4].map((offset) =>
    linearize(parseInt(raw.slice(offset, offset + 2), 16) / 255)
  );
  const [r = 0, g = 0, b = 0] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two colors (range 1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Heading/eyebrow/link tone for a storefront palette: the brand `primary`
 * when it reads against both the page background and card surfaces, else the
 * palette `text` color (which every preset must provide with an AA floor).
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

/** WCAG relative luminance of pure white (channel value 1.0 exactly). */
const LUMINANCE_WHITE = 1;

/**
 * Whether an accent-filled CTA needs its dark ink fallback instead of a white
 * label. Accent CTAs render a white label; dark lookbook templates ship light
 * metallic accents where white would be unreadable, so the renderer swaps to
 * the palette background tone as the label ink.
 */
export function accentLabelNeedsDarkInk(accent: string): boolean {
  return (LUMINANCE_WHITE + 0.05) / (relativeLuminance(accent) + 0.05) < WCAG_AA_NORMAL_TEXT;
}
