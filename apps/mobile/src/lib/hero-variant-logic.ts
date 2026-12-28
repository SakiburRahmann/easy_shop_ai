/**
 * Hero variant parity contract — mobile mirror of the web storefront hero.
 *
 * The template catalog declares `heroVariant: 'split' | 'centered' | 'overlay' |
 * 'minimal'` (apps/web/src/lib/templates/presets.ts). The web renderer
 * (apps/web/src/components/storefront/StorefrontRenderer.tsx, `case 'hero'`)
 * branches on strict equality: `overlay` gets a full-bleed image with a
 * 3-stop gradient scrim and white inks, `centered` centers the stacked
 * column, and `split` AND `minimal` fall through the same stacked grid (web
 * has no `minimal` branch — the two minimal templates render exactly like
 * split). This module pins the parts of that contract that must never drift,
 * so a web-side visual change fails a node test here instead of silently
 * desynchronizing native rendering.
 *
 * Node-safe by convention (mirrors storefront-typography-logic.ts): no
 * react-native imports — the renderer consumes these values, tests run under
 * plain `npx tsx --test`.
 */

/** Every heroVariant the catalog can emit (presets.ts line 109). */
export type HeroVariant = 'overlay' | 'split' | 'centered' | 'minimal';

/**
 * Resolve a section's heroVariant to the layout the web renderer would pick.
 *
 * Web compares `section.variant === 'overlay'` / `=== 'centered'` strictly
 * and renders everything else through the stacked fallback — including the
 * catalog default `'split'`, the schema default `'default'`, and any
 * unexpected value. Case sensitivity is deliberate parity: `'Overlay'` is not
 * `overlay` on web either.
 */
export function resolveHeroVariant(variant: unknown): HeroVariant {
  if (
    variant === 'overlay' ||
    variant === 'centered' ||
    variant === 'minimal' ||
    variant === 'split'
  ) {
    return variant;
  }
  return 'split';
}

/**
 * Overlay scrim gradient stops, top → bottom, as rgba strings for
 * expo-linear-gradient.
 *
 * Web parity, verbatim from StorefrontRenderer.tsx overlay branch:
 *   from-black/80 via-black/45 to-black/25
 * (tailwind `from-*` = gradient start = bottom here because the web gradient
 * runs upward (tailwind to-t direction); the top of the screen is the lightest stop, the
 * text zone near the bottom is the darkest). The scrim IS the accessibility
 * mechanism for white overlay text — same answer web ships; recomputing inks
 * per-image is impossible for merchant photography, and every overlay
 * template on web renders exactly this scrim.
 */
export const HERO_OVERLAY_SCRIM_STOPS: [string, string, string] = [
  'rgba(0, 0, 0, 0.25)', // to-black/25 — top edge
  'rgba(0, 0, 0, 0.45)', // via-black/45 — middle
  'rgba(0, 0, 0, 0.80)', // from-black/80 — bottom (text zone)
];

/**
 * Ken-burns hero zoom, verbatim from web globals.css `.sb-kenburns`:
 * scale 1 → 1.07 (at 50%) → 1 over an 18s ease-in-out infinite loop,
 * transform-only so it never triggers layout (web: `will-change: transform`;
 * mobile: `useNativeDriver: true`). Gated off under the OS reduce-motion
 * setting exactly like the web `@media (prefers-reduced-motion: reduce)`
 * block kills `.sb-kenburns`.
 */
export const HERO_KENBURNS = {
  scaleFrom: 1,
  scaleTo: 1.07,
  durationMs: 18_000,
} as const;

/** Overlay height — web `min-h-[460px]` at mobile widths (md:540 is web-only). */
export const HERO_OVERLAY_MIN_HEIGHT = 460;
