import { Platform } from 'react-native';

/**
 * Haptic feedback — light impact on commerce actions (wishlist, compare,
 * follow, add-to-cart), the way Shopify/Amazon mobile apps confirm touches.
 * Safe no-ops everywhere the engine can't exist (web, CI, node tests) so no
 * call site ever needs guarding. Fire-and-forget by design.
 * Pure decision logic lives in ./haptics-logic (node-safe, unit-tested).
 */
import { hapticsPlatformEnabled } from './haptics-logic';

export { hapticsPlatformEnabled };

type HapticsLike = {
  impactAsync: (style: unknown) => Promise<void>;
  ImpactFeedbackStyle: { Light: unknown };
};

let cached: HapticsLike | null | undefined;

function loadModule(): HapticsLike | null {
  if (cached !== undefined) return cached;
  if (!hapticsPlatformEnabled(Platform.OS)) {
    cached = null;
    return cached;
  }
  try {
    // Lazy require keeps the native module off the critical path and lets
    // node-side tests import sibling libs without touching Expo modules.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate lazy require: keeps the Expo native module off the critical path and lets node-side tests import sibling libs (see comment above)
    const mod = require('expo-haptics') as Partial<HapticsLike> | undefined;
    cached =
      mod && typeof mod.impactAsync === 'function' && mod.ImpactFeedbackStyle
        ? (mod as HapticsLike)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function fireHapticLight(): void {
  const mod = loadModule();
  if (!mod) return;
  void mod.impactAsync(mod.ImpactFeedbackStyle.Light).catch(() => {
    // Device without haptics support — silently skip.
  });
}
