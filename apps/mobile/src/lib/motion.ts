/**
 * RN-bound motion hooks for the mobile app — built ONLY on react-native core
 * `Animated` + `AccessibilityInfo` (no new native deps, so expo prebuild and
 * the APK release gate are untouched). Pure contracts live in ./motion-logic.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import {
  ENTRANCE,
  entranceDelayForIndex,
  pressScaleForState,
  SKELETON,
  skeletonInterpolation,
} from './motion-logic';

export interface EntranceStyle {
  opacity: Animated.Value;
  translateY: Animated.Value;
}

/** Tracks the OS "reduce motion" accessibility setting live. */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    }).catch(() => {
      /* setting unavailable — keep the non-reduced default */
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduceMotion;
}

export interface EntranceOptions {
  /** Position in a grid/list — drives the stagger delay (capped). */
  index?: number;
  /** Explicit delay override (ms). Takes precedence over `index`. */
  delayMs?: number;
  /** Skip the animation entirely (renders final state immediately). */
  disabled?: boolean;
}

export interface EntranceStyle {
  opacity: Animated.Value;
  translateY: Animated.Value;
}

/**
 * One-shot fade-up entrance on mount. With reduce-motion on, the view renders
 * in its final state with no animation.
 */
export function useEntrance(options: EntranceOptions = {}): { style: EntranceStyle } {
  const { index, delayMs, disabled } = options;
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(disabled || reduceMotion ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(disabled || reduceMotion ? 0 : ENTRANCE.distance),
  ).current;
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    if (disabled || reduceMotion) {
      // Snap to final state — no motion requested.
      opacity.setValue(1);
      translateY.setValue(0);
      started.current = true;
      return;
    }
    started.current = true;
    const delay = delayMs ?? entranceDelayForIndex(index);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: ENTRANCE.durationMs,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: ENTRANCE.durationMs,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, [disabled, delayMs, index, opacity, reduceMotion, translateY]);

  const styleRef = useRef<EntranceStyle>({ opacity, translateY });
  return { style: styleRef.current };
}

export interface PressScaleResult {
  style: { scale: Animated.Value };
  handlers: {
    onPressIn: () => void;
    onPressOut: () => void;
  };
}

/**
 * Seamless skeleton shimmer: a looping triangle pulse between SKELETON bounds.
 * Under reduce-motion the placeholders hold a static mid opacity (no loop).
 */
export function useSkeletonPulse(): { opacity: Animated.AnimatedInterpolation<number> } {
  const progress = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: SKELETON.periodMs,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduceMotion]);

  const ranges = skeletonInterpolation();
  return { opacity: progress.interpolate(ranges) };
}

/**
 * Gentle press-down scale feedback for touchables. Pairs with the host
 * TouchableOpacity's own activeOpacity. No-op under reduce-motion.
 */
export function usePressScale(): PressScaleResult {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;

  const toScale = (pressed: boolean) => {
    const target = pressScaleForState(pressed, reduceMotion);
    Animated.spring(scale, {
      toValue: target,
      speed: 40,
      bounciness: 6,
      useNativeDriver: true,
    }).start();
  };

  // Fresh handlers each render so a live reduce-motion toggle is honored
  // (a useRef'd first-render closure would freeze the initial setting).
  return { style: { scale }, handlers: { onPressIn: () => toScale(true), onPressOut: () => toScale(false) } };
}
