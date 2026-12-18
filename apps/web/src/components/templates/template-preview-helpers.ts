import type { StoreTheme } from '@easyshop/shared';
// Relative (not '@/lib/...'): the unit-test runner (tsx --test) does not
// resolve tsconfig path aliases for imports pulled in from components/.
import { UNSPLASH_HOST } from '../../lib/img-variants';

/**
 * Design widths for the scaled live template previews.
 * The preview surface is rendered at a fixed width and scaled down with a CSS
 * transform so the miniature matches the real storefront pixel-for-pixel.
 */
export const PREVIEW_DESKTOP_WIDTH = 1280;
export const PREVIEW_MOBILE_WIDTH = 390;

/**
 * Mirrors RADIUS_CLASS in StorefrontRenderer.tsx so previews use the exact
 * same corner rounding as the live storefront. Keep the two maps in sync.
 */
export const RADIUS_CLASS: Record<string, string> = {
  none: 'rounded-none',
  sm: 'rounded-md',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  full: 'rounded-3xl',
};

export function radiusClassFor(theme: Pick<StoreTheme, 'radius'> | undefined): string {
  return RADIUS_CLASS[theme?.radius ?? ''] ?? 'rounded-xl';
}

/**
 * Builds the Google Fonts stylesheet URL for a template's display + body font,
 * using the same URL shape as StorefrontRenderer's font loader.
 */
export function buildFontsHref(fonts: Array<string | undefined | null>): string {
  const unique = Array.from(new Set(fonts.filter((f): f is string => Boolean(f && f.trim()))));
  if (unique.length === 0) return '';
  const families = unique
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/**
 * Scale factor that fits a fixed-width design into a measured container.
 * Never upscales past 1 — previews only shrink.
 */
export function computeScale(containerWidth: number, designWidth: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1;
  if (!Number.isFinite(designWidth) || designWidth <= 0) return 1;
  return Math.min(1, containerWidth / designWidth);
}

/**
 * Height of the scaled frame: the unscaled design height times the scale,
 * so the container reserves exactly the visible space.
 */
export function scaledHeight(containerWidth: number, designWidth: number, designHeight: number): number {
  const scale = computeScale(containerWidth, designWidth);
  if (!Number.isFinite(designHeight) || designHeight <= 0) return 0;
  return designHeight * scale;
}

/**
 * Templates reference Unsplash imagery at hero sizes (w=1400). Previews render
 * many images at once, so request smaller variants for the same photo to keep
 * the gallery fast. Non-Unsplash URLs are returned untouched.
 */
export function previewImageUrl(rawUrl: string | undefined, width: number): string {
  if (!rawUrl) return '';
  // Host-exact allowlist (CodeQL #3): the old substring
  // `includes(UNSPLASH_HOST)` check accepted spoof forms — an
  // attacker-controlled suffix host (unsplash name embedded in a longer
  // hostname), the userinfo trick (unsplash name before an `@`), and unsplash
  // names embedded in a query string. Parse and compare the hostname instead
  // — same allowlist pattern as img-variants.thumbnailUrl. The concrete
  // spoof forms are pinned in template-preview-helpers.test.ts.
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (parsed.hostname !== UNSPLASH_HOST) return rawUrl;
  parsed.searchParams.set('w', String(width));
  if (parsed.searchParams.get('q')) parsed.searchParams.set('q', '60');
  return parsed.toString();
}
