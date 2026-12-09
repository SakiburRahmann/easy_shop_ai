/**
 * Pure motion contracts for the mobile app — NO react-native imports here so
 * node:test suites can exercise them directly (same pattern as push-route.ts).
 * The RN-bound hooks that consume these live in ./motion.ts.
 */

export const ENTRANCE = {
  durationMs: 360,
  staggerStepMs: 60,
  maxStaggerDelayMs: 420,
  distance: 14,
} as const;

export const PRESS_SCALE = 0.97;

/** Skeleton shimmer contract: seamless triangle pulse between the two bounds. */
export const SKELETON = {
  minOpacity: 0.35,
  maxOpacity: 0.75,
  periodMs: 1100,
} as const;

export function skeletonInterpolation(): {
  inputRange: number[];
  outputRange: number[];
} {
  return {
    inputRange: [0, 0.5, 1],
    outputRange: [SKELETON.minOpacity, SKELETON.maxOpacity, SKELETON.minOpacity],
  };
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Ease-out cubic: fast settle, gentle landing — matches the web motion token. */
export function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

/**
 * Opacity/translateY pair for an entrance at `progress` (0..1).
 * progress 0  -> fully hidden, shifted down by `distance`
 * progress 1  -> fully visible, translateY 0
 */
export function entranceProgressStyle(
  progress: number,
  distance: number = ENTRANCE.distance,
): { opacity: number; translateY: number } {
  const eased = easeOutCubic(progress);
  return {
    opacity: eased,
    translateY: (1 - eased) * distance,
  };
}

/**
 * Stagger delay for a card at `index` in a grid/list. First paint order only —
 * capped so long lists never feel sluggish waiting on the tail.
 */
export function entranceDelayForIndex(
  index: number | undefined | null,
  stepMs: number = ENTRANCE.staggerStepMs,
  maxDelayMs: number = ENTRANCE.maxStaggerDelayMs,
): number {
  // stepMs <= 0 (or non-finite) means "no stagger" — everything animates together.
  const safeStep = Number.isFinite(stepMs) && stepMs > 0 ? stepMs : 0;
  const safeMax = Number.isFinite(maxDelayMs) && maxDelayMs >= 0 ? maxDelayMs : ENTRANCE.maxStaggerDelayMs;
  const safeIndex = typeof index === 'number' && Number.isFinite(index) && index > 0 ? Math.floor(index) : 0;
  return Math.min(safeIndex * safeStep, safeMax);
}

/**
 * Scale factor while a pressable is active. Honors the OS reduce-motion
 * setting: when reduced, taps give NO scale feedback (opacity is handled by
 * TouchableOpacity's activeOpacity already).
 */
export function pressScaleForState(pressed: boolean, reduceMotion: boolean): number {
  if (reduceMotion) return 1;
  return pressed ? PRESS_SCALE : 1;
}
