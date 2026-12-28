/**
 * Mobile design tokens aligned with the shipped Storefront Classic design
 * language (docs/design/DESIGN_LANGUAGE.md as superseded 2026-12-16; web
 * reality: apps/web globals.css, PRs #374/#375). Primary commerce actions are
 * near-black ink fills (white text) in light mode, inverted cleanly in dark
 * mode — the reference template's black-button restraint. ONE brand accent:
 * the uploaded reference template's soft indigo #717fe0 (light) / #9aa5ff
 * (dark, the web dark accent) for links, highlights and small emphasis —
 * never a CTA fill. Preserves the `COLORS` / `RADII` / `SKELETON` /
 * `formatMoney` surface consumed by all Expo screens while unifying palette,
 * dark-mode semantic values, spacing, typography, and WCAG AA contrast helpers.
 */

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkMuted: string;
  inkSoft: string;
  primary: string;
  primarySoft: string;
  primaryTextOnBg: string;
  accent: string;
  border: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
}

export const LIGHT_COLORS: ThemePalette = {
  bg: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceAlt: '#F4F4F5',
  ink: '#18181B',
  inkMuted: '#52525B',
  inkSoft: '#3F3F46',
  primary: '#18181B',
  primarySoft: '#F4F4F5',
  primaryTextOnBg: '#FFFFFF',
  // Atelier accent, aligned with web globals.css --color-accent. Chosen over
  // the previous indigo because it passes WCAG AA as TEXT on light surfaces
  // (4.97:1 on #FAFAFA, 5.19:1 on #FFFFFF — the old #717FE0 measured 3.46),
  // keeps white-on-fill above 4.5 (5.19:1), and restores cross-platform
  // parity: mobile links/active states now match what web renders.
  accent: '#C8390C',
  border: '#E4E4E7',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
};

export const DARK_COLORS: ThemePalette = {
  bg: '#09090B',
  surface: '#111114',
  surfaceAlt: '#18181B',
  ink: '#FAFAFA',
  inkMuted: '#A1A1AA',
  inkSoft: '#D4D4D8',
  primary: '#FAFAFA',
  primarySoft: '#27272A',
  primaryTextOnBg: '#09090B',
  accent: '#9AA5FF',
  border: '#27272A',
  success: '#4ADE80',
  successSoft: '#052E16',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  danger: '#F87171',
  dangerSoft: '#450A0A',
};

/** Default light palette export consumed across existing screens. */
export const COLORS: ThemePalette = LIGHT_COLORS;

/**
 * Brand-true contact-channel fills (mobile contact-float parity with the web
 * #485 float): the only vendor marks allowed in the product, defined here as
 * tokens so screens carry no raw hex (RFC-005 TIER3 counts hex outside this
 * token home). onMark is the glyph color on any channel fill.
 */
export const CONTACT_CHANNEL_COLORS = {
  whatsapp: '#25D366',
  messenger: '#0084FF',
} as const;

export const ON_BRAND_MARK = '#FFFFFF';

export function getThemeColors(scheme: 'light' | 'dark' | null | undefined): ThemePalette {
  return scheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const TYPOGRAPHY = {
  displaySize: 28,
  headingSize: 20,
  titleSize: 16,
  bodySize: 14,
  captionSize: 12,
  microSize: 11,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/** Skeleton placeholder palette aligned with Zinc light & dark surfaces. */
export const SKELETON = {
  base: '#E4E4E7',
  darkBase: '#27272A',
  pulseFrom: 0.45,
  pulseTo: 0.9,
  pulseMs: 900,
} as const;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

export function formatMoney(cents: number, currency = 'USD'): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  const code = (currency || 'USD').toUpperCase();
  const negative = safeCents < 0;
  const abs = Math.abs(safeCents);
  const amount = code === 'JPY' ? Math.round(abs / 100).toString() : (abs / 100).toFixed(2);
  const symbol = CURRENCY_SYMBOLS[code];
  const formatted = symbol ? `${symbol}${amount}` : `${code} ${amount}`;
  return negative ? `-${formatted}` : formatted;
}

function linearChannel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Computes WCAG 2.1 contrast ratio between two #RRGGBB hex colors. */
export function contrastRatio(hexA: string, hexB: string): number {
  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
      throw new Error(`Invalid 6-digit hex color: ${hex}`);
    }
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const lum = (hex: string) => {
    const [r, g, b] = parse(hex);
    return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
