import { MOTION } from './theme';

/**
 * Node-safe motion math (no react-native imports) so the timing rules are
 * unit-testable via `npm test` (tsx --test). Components read these instead of
 * hard-coding durations, which keeps every screen on the same feel.
 */

export function staggerDelayMs(index: number, stepMs: number = MOTION.staggerMs): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  // Cap the wait so long lists don't feel sluggish for the last items
  // (Amazon caps perceived stagger too — after ~8 items animate together).
  const maxIndex = 8;
  return Math.min(Math.floor(index), maxIndex) * stepMs;
}

/** Duration + easing *name* (component layer maps the name to RN Easing). */
export function entranceTiming(durationMs: number = MOTION.duration.base): {
  duration: number;
  easing: 'out-quad';
} {
  return { duration: Math.max(1, durationMs), easing: 'out-quad' };
}

export const SPRING_CONFIG = {
  damping: MOTION.spring.damping,
  stiffness: MOTION.spring.stiffness,
  mass: MOTION.spring.mass,
};
