import { Platform } from 'react-native';

/**
 * Haptic feedback wrapper. Native app feel (Shopify/Amazon apps give light
 * impact feedback on wishlist/cart/compare actions), with safe no-ops so the
 * app never crashes on platforms without a haptics engine (web, CI, tests).
 * Fire-and-forget: callers use `fireHapticLight()` and never await.
 */

type HapticsLike = {
  impactAsync: (style: unknown) => Promise<void>;
  ImpactFeedbackStyle: { Light: unknown };
};

let cached: HapticsLike | null = null;
let probeDone = false;

function loadModule(): HapticsLike | null {
  if (probeDone) return cached;
  probeDone = true;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    // Lazy require keeps the native module off the critical path and lets
    // node-side tests import sibling libs without touching Expo modules.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-haptics') as Partial<HapticsLike> | undefined;
    cached = mod && typeof mod.impactAsync === 'function' && mod.ImpactFeedbackStyle ? (mod as HapticsLike) : null;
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
