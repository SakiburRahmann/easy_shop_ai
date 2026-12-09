import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { COLORS, SKELETON } from '../lib/theme';
import { useReduceMotion } from '../lib/motion';

/**
 * Amazon-app-style pulsing gray loading blocks. Replace spinners where the
 * page layout is already known (feeds, grids, directories) — the skeleton
 * previews the real layout so first paint feels instant instead of blank.
 * Built on the shared reduce-motion hook: accessibility setting renders
 * static blocks with no pulse.
 */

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
  const reduceMotion = useReduceMotion();
  const pulse = useRef(new Animated.Value(SKELETON.pulseFrom)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: SKELETON.pulseTo,
          duration: SKELETON.pulseMs,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: SKELETON.pulseFrom,
          duration: SKELETON.pulseMs,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  const opacity = reduceMotion ? 1 : pulse;

  return (
    <Animated.View
      style={[
        { width: width ?? '100%', height, borderRadius: radius, backgroundColor: SKELETON.base, opacity },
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
