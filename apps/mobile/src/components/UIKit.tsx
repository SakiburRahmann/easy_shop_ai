import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import { Heart, Scale, Star, Store as StoreIcon } from 'lucide-react-native';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import { resolveProductImageUri, resolveStoreCoverUri } from '../lib/config';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { entranceDelayForIndex } from '../lib/motion-logic';
import { useEntrance, usePressScale, useSkeletonPulse } from '../lib/motion';

/** Shimmering placeholder block used by the skeleton loaders below. */
function SkeletonBox({
  width,
  height,
  radius = RADII.sm,
  style,
}: {
  width: number | `${number}%`;
  height: number;
  radius?: number;
  style?: ViewStyle;
}) {
  const { opacity } = useSkeletonPulse();
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: COLORS.surfaceAlt,
          opacity,
        },
        style,
      ]}
    />
  );
}

/** Web-grade loading state for 2-column product grids (Home, Search). */
export function ProductGridSkeleton({ tiles = 4 }: { tiles?: number }) {
  const rows = Math.max(1, Math.ceil(tiles / 2));
  return (
    <View style={styles.skeletonWrap} accessibilityLabel="Loading products">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <View key={rowIdx} style={styles.skeletonGridRow}>
          {[0, 1].map((col) => (
            <View key={col} style={styles.skeletonCard}>
              <SkeletonBox width={'100%' as `${number}%`} height={156} radius={0} />
              <View style={{ padding: 11, gap: 8 }}>
                <SkeletonBox width={'45%' as `${number}%`} height={11} />
                <SkeletonBox width={'90%' as `${number}%`} height={14} />
                <SkeletonBox width={'60%' as `${number}%`} height={15} />
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Loading state for vertical store rows (directory). */
export function StoreRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.skeletonWrap} accessibilityLabel="Loading stores">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={styles.skeletonStoreCard}>
          <SkeletonBox width={'100%' as `${number}%`} height={118} radius={0} />
          <View style={{ padding: 14, gap: 10, flexDirection: 'row', alignItems: 'center' }}>
            <SkeletonBox width={40} height={40} radius={20} />
            <View style={{ flex: 1, gap: 6 }}>
              <SkeletonBox width={'55%' as `${number}%`} height={14} />
              <SkeletonBox width={'80%' as `${number}%`} height={11} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

export function LoadingView({ label = 'Loading...' }: { label?: string }) {
  return (
    <View style={styles.centerBox}>
      <ActivityIndicator size="large" color={COLORS.primary} />
      <Text style={styles.mutedText}>{label}</Text>
    </View>
  );
}

export function ErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.centerBox}>
      <Text style={styles.errorTitle}>Something went wrong</Text>
      <Text style={styles.mutedText}>{message}</Text>
      {onRetry && (
        <TouchableOpacity style={styles.retryBtn} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.retryText}>Try Again</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function EmptyView({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.centerBox}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle ? <Text style={styles.mutedText}>{subtitle}</Text> : null}
      {actionLabel && onAction ? (
        <TouchableOpacity style={styles.retryBtn} onPress={onAction} accessibilityRole="button">
          <Text style={styles.retryText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button">
          <Text style={styles.sectionAction}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
}) {
  const palette = {
    neutral: { bg: COLORS.surfaceAlt, fg: COLORS.inkSoft },
    primary: { bg: COLORS.primarySoft, fg: COLORS.primary },
    success: { bg: COLORS.successSoft, fg: COLORS.success },
    warning: { bg: COLORS.warningSoft, fg: COLORS.warning },
    danger: { bg: COLORS.dangerSoft, fg: COLORS.danger },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.badgeText, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  style,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'outline';
  style?: ViewStyle;
}) {
  const bg =
    variant === 'primary'
      ? COLORS.ink
      : variant === 'secondary'
        ? COLORS.primary
        : 'transparent';
  const borderWidth = variant === 'outline' ? 1 : 0;
  const textColor = variant === 'outline' ? COLORS.ink : '#FFFFFF';
  const press = usePressScale();

  return (
    <TouchableOpacity
      style={[
        styles.primaryBtn,
        { backgroundColor: bg, borderWidth, borderColor: COLORS.border, opacity: disabled ? 0.55 : 1 },
        style,
      ]}
      onPress={onPress}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      disabled={disabled || loading}
      accessibilityRole="button"
    >
      <Animated.View style={{ transform: [{ scale: press.style.scale }] }}>
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : (
          <Text style={[styles.primaryBtnText, { color: textColor }]}>{label}</Text>
        )}
      </Animated.View>
    </TouchableOpacity>
  );
}

export function ProductCard({
  product,
  onPress,
  onToggleWishlist,
  onToggleCompare,
  isWishlisted,
  isCompared,
  compact,
  index,
}: {
  product: ProductDTO;
  onPress: () => void;
  onToggleWishlist?: () => void;
  onToggleCompare?: () => void;
  isWishlisted?: boolean;
  isCompared?: boolean;
  compact?: boolean;
  /** Position in the hosting grid/list — drives the staggered entrance. */
  index?: number;
}) {
  const imageUri = resolveProductImageUri(product.images);
  const entrance = useEntrance({ index });
  const press = usePressScale();

  return (
    <Animated.View
      style={[
        compact ? styles.productCardCompact : styles.productCardCell,
        { opacity: entrance.style.opacity, transform: [{ translateY: entrance.style.translateY }] },
      ]}
    >
      <TouchableOpacity
        style={styles.productCard}
        onPress={onPress}
        onPressIn={press.handlers.onPressIn}
        onPressOut={press.handlers.onPressOut}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={product.title}
      >
        <Animated.View style={{ transform: [{ scale: press.style.scale }] }}>
          <View style={styles.productImageWrap}>
            <Image source={{ uri: imageUri }} style={styles.productImage} resizeMode="cover" />
            <View style={styles.cardActions}>
              {onToggleWishlist && (
                <TouchableOpacity
                  style={styles.iconCircle}
                  onPress={onToggleWishlist}
                  accessibilityLabel="Toggle wishlist"
                >
                  <Heart
                    size={15}
                    color={isWishlisted ? COLORS.danger : COLORS.ink}
                    fill={isWishlisted ? COLORS.danger : 'transparent'}
                  />
                </TouchableOpacity>
              )}
              {onToggleCompare && (
                <TouchableOpacity
                  style={[styles.iconCircle, isCompared ? { backgroundColor: COLORS.primary } : null]}
                  onPress={onToggleCompare}
                  accessibilityLabel="Toggle compare"
                >
                  <Scale size={14} color={isCompared ? '#FFFFFF' : COLORS.ink} />
                </TouchableOpacity>
              )}
            </View>
            {product.fulfillmentType !== 'physical' && (
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {product.fulfillmentType === 'digital' ? 'Digital' : 'Bookable'}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.productBody}>
            {product.storeName ? (
              <Text style={styles.storeMeta} numberOfLines={1}>
                {product.storeName}
              </Text>
            ) : null}
            <Text style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </Text>
            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatMoney(product.priceCents)}</Text>
              {product.compareAtPriceCents && product.compareAtPriceCents > product.priceCents ? (
                <Text style={styles.comparePrice}>{formatMoney(product.compareAtPriceCents)}</Text>
              ) : null}
            </View>
            <View style={styles.ratingRow}>
              <Star size={12} color="#D97706" fill="#D97706" />
              <Text style={styles.ratingText}>
                {product.ratingAvg.toFixed(1)} ({product.ratingCount})
              </Text>
            </View>
          </View>
        </Animated.View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export function StoreCard({
  store,
  onVisit,
  onToggleFollow,
  isFollowing,
  index,
}: {
  store: StoreDTO;
  onVisit: () => void;
  onToggleFollow?: () => void;
  isFollowing?: boolean;
  /** Position in the hosting list — drives the staggered entrance. */
  index?: number;
}) {
  const coverUri = resolveStoreCoverUri(store.coverUrl);
  const entrance = useEntrance({ index });

  return (
    <Animated.View
      style={[
        styles.storeCard,
        { opacity: entrance.style.opacity, transform: [{ translateY: entrance.style.translateY }] },
      ]}
    >
      <Image source={{ uri: coverUri }} style={styles.storeCover} resizeMode="cover" />
      <View style={styles.storeBody}>
        <View style={styles.storeHeadRow}>
          <View style={styles.storeAvatar}>
            {store.logoUrl ? (
              <Image source={{ uri: store.logoUrl }} style={styles.storeAvatarImg} />
            ) : (
              <StoreIcon size={18} color={COLORS.primary} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.storeName} numberOfLines={1}>
              {store.name}
            </Text>
            <Text style={styles.storeMeta} numberOfLines={1}>
              {store.ratingAvg.toFixed(1)} / 5 · {store.productCount} items · {store.followerCount} followers
            </Text>
          </View>
          {onToggleFollow && (
            <TouchableOpacity
              style={[styles.followBtn, isFollowing ? styles.followBtnActive : null]}
              onPress={onToggleFollow}
            >
              <Text style={[styles.followText, isFollowing ? { color: '#FFFFFF' } : null]}>
                {isFollowing ? 'Following' : 'Follow'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {store.tagline ? (
          <Text style={styles.storeTagline} numberOfLines={2}>
            {store.tagline}
          </Text>
        ) : null}
        <TouchableOpacity style={styles.visitBtn} onPress={onVisit} accessibilityRole="button">
          <Text style={styles.visitBtnText}>Visit Store</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    flex: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  mutedText: { color: COLORS.inkMuted, fontSize: 14, textAlign: 'center' },
  errorTitle: { color: COLORS.danger, fontSize: 16, fontWeight: '700' },
  emptyTitle: { color: COLORS.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
  },
  retryText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 12,
  },
  sectionTitle: { fontSize: 19, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.3 },
  sectionSub: { fontSize: 13, color: COLORS.inkMuted, marginTop: 2 },
  sectionAction: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  primaryBtn: {
    height: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  productCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    flex: 1,
  },
  productCardCell: { flex: 1 },
  skeletonWrap: { padding: 16, gap: 14 },
  skeletonGridRow: { flexDirection: 'row', gap: 10 },
  skeletonCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  skeletonStoreCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  productCardCompact: { width: 176, flex: 0, marginRight: 12 },
  productImageWrap: { height: 156, backgroundColor: COLORS.surfaceAlt, position: 'relative' },
  productImage: { width: '100%', height: '100%' },
  cardActions: { position: 'absolute', top: 8, right: 8, gap: 6 },
  iconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typePill: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(17,19,21,0.82)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  typePillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  productBody: { padding: 11, gap: 4 },
  productTitle: { fontSize: 14, fontWeight: '600', color: COLORS.ink, lineHeight: 19 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  price: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  comparePrice: {
    fontSize: 12,
    color: COLORS.inkMuted,
    textDecorationLine: 'line-through',
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { fontSize: 12, color: COLORS.inkMuted, fontWeight: '500' },
  storeCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    marginBottom: 14,
  },
  storeCover: { width: '100%', height: 118, backgroundColor: COLORS.surfaceAlt },
  storeBody: { padding: 14, gap: 10 },
  storeHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  storeAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  storeAvatarImg: { width: '100%', height: '100%' },
  storeName: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  storeMeta: { fontSize: 12, color: COLORS.inkMuted },
  storeTagline: { fontSize: 13, color: COLORS.inkSoft, lineHeight: 19 },
  followBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  followBtnActive: { backgroundColor: COLORS.ink },
  followText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  visitBtn: {
    backgroundColor: COLORS.ink,
    paddingVertical: 11,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  visitBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
