import React, { useEffect, useState } from 'react';
import {
  Image,
  ImageProps,
  Pressable,
  PressableProps,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, MOTION, SKELETON } from '../lib/theme';
import { SPRING_CONFIG, staggerDelayMs } from '../lib/motion';

/**
 * Motion primitives shared by every screen. One place owns press feedback,
 * entrance reveals, skeletons and image fade-in so the whole app moves the
 * way Shopify/Amazon mobile apps do: quick, subtle, consistent.
 */

export function PressableScale({
  children,
  style,
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      style={[animated, style]}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(MOTION.pressScale, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Fade + rise entrance, once on mount. Pass `index` for staggered lists. */
export function Reveal({
  children,
  index = 0,
  style,
}: {
  children: React.ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue<number>(MOTION.entranceOffset);

  useEffect(() => {
    opacity.value = withDelay(
      staggerDelayMs(index),
      withTiming(1, { duration: MOTION.duration.base, easing: Easing.out(Easing.quad) }),
    );
    translateY.value = withDelay(
      staggerDelayMs(index),
      withTiming(0, { duration: MOTION.duration.base, easing: Easing.out(Easing.quad) }),
    );
  }, [index, opacity, translateY]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animated, style]}>{children}</Animated.View>;
}

/** Pulsing gray block — the Amazon-style loading placeholder. */
export function Skeleton({
  width,
  height,
  radius = 8,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue<number>(SKELETON.pulseFrom);
  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(SKELETON.pulseTo, { duration: SKELETON.pulseMs, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        { width: width ?? '100%', height, borderRadius: radius, backgroundColor: SKELETON.base },
        animated,
        style,
      ]}
    />
  );
}

export function ProductCardSkeleton({ width }: { width?: number | `${number}%` }) {
  return (
    <View style={[skeletonStyles.card, width != null ? { width } : null]}>
      <Skeleton height={156} radius={0} />
      <View style={skeletonStyles.body}>
        <Skeleton height={10} width="40%" />
        <Skeleton height={13} width="90%" />
        <Skeleton height={13} width="60%" />
        <Skeleton height={15} width="45%" />
      </View>
    </View>
  );
}

export function StoreCardSkeleton() {
  return (
    <View style={skeletonStyles.storeCard}>
      <Skeleton height={118} radius={0} />
      <View style={skeletonStyles.storeBody}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Skeleton height={40} width={40} radius={20} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton height={13} width="55%" />
            <Skeleton height={10} width="80%" />
          </View>
        </View>
        <Skeleton height={13} width="92%" />
        <Skeleton height={38} radius={12} />
      </View>
    </View>
  );
}

/** Image that fades in on load (prevents the raw pop-in on slow networks). */
export function FadeInImage({
  style,
  ...rest
}: Omit<ImageProps, 'source' | 'style'> & {
  source: { uri: string };
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue(0);
  const [ready, setReady] = useState(false);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    if (ready) {
      opacity.value = withTiming(1, { duration: MOTION.duration.base, easing: Easing.out(Easing.quad) });
    }
  }, [ready, opacity]);

  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, animated]}>
        <Image {...rest} style={StyleSheet.absoluteFill} onLoad={() => setReady(true)} />
      </Animated.View>
    </View>
  );
}

const skeletonStyles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    flex: 1,
  },
  body: { padding: 11, gap: 6 },
  storeCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    marginBottom: 14,
  },
  storeBody: { padding: 14, gap: 10 },
});
