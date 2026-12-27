import { Platform } from 'react-native';
import { resolveDisplayFontFamily } from './storefront-typography-logic';

/**
 * RN-bound storefront typography wrapper (mobile lane, 2026-12-28 wave).
 *
 * The DNA classification lives in `storefront-typography-logic.ts` (pure,
 * node-safe, unit-tested); this module only performs the platform pick so
 * components get a single `fontFamily` value ready for a Text style.
 * `undefined` = default class = keep the system font — callers spread the
 * result into their style arrays and RN ignores absent keys.
 */
export function resolveDisplayFontFamilyRn(font: unknown): string | undefined {
  const family = resolveDisplayFontFamily(font);
  if (!family) return undefined;
  return Platform.select({ ios: family.ios, android: family.android, default: family.ios });
}

export { classifyDisplayFont } from './storefront-typography-logic';
export type { StorefrontFontClass } from './storefront-typography-logic';
