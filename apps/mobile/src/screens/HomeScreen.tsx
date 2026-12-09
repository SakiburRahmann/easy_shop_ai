import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Scale, Search, ShieldCheck, Sparkles } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BUSINESS_TAXONOMY, type ProductDTO, type StoreDTO } from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';
import { EmptyView, ErrorView, ProductCard, SectionHeader, StoreCard } from '../components/UIKit';
import { PressableScale, Reveal, Skeleton, ProductCardSkeleton, StoreCardSkeleton } from '../components/Motion';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Home'>;

interface HomePayload {
  featuredStores: StoreDTO[];
  trendingProducts: ProductDTO[];
  bestSellingProducts: ProductDTO[];
  newArrivals: ProductDTO[];
}

export function HomeScreen({ navigation }: Props) {
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist, compareIds, toggleCompare, clearCompare } = useCart();
  const [data, setData] = useState<HomePayload | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [homeRes, recentRes] = await Promise.all([
          apiGet<HomePayload>('/marketplace/home'),
          user
            ? apiGet<{ products: ProductDTO[] }>('/me/recently-viewed?limit=10').catch(() => null)
            : Promise.resolve(null),
        ]);
        setData(homeRes.data);
        setRecentlyViewed(user ? (recentRes?.data?.products ?? []) : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load marketplace');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.heroBanner}>
            <Skeleton height={11} width="55%" radius={4} />
            <Skeleton height={30} width="85%" radius={6} />
            <Skeleton height={44} radius={12} />
          </View>
          <Skeleton height={17} width="45%" radius={4} style={{ marginBottom: 12 }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 22 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} height={38} width={110} radius={8} style={{ marginRight: 8 }} />
            ))}
          </ScrollView>
          {Array.from({ length: 2 }).map((_, i) => (
            <StoreCardSkeleton key={i} />
          ))}
          <View style={{ height: 22 }} />
          <Skeleton height={17} width="35%" radius={4} style={{ marginBottom: 12 }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 22 }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <ProductCardSkeleton key={i} width={176} />
            ))}
          </ScrollView>
        </ScrollView>
      </View>
    );
  }
  if (error && !data) return <ErrorView message={error} onRetry={() => void load()} />;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
      >
        <View style={styles.heroBanner}>
          <LinearGradient
            colors={['#20262E', COLORS.ink, '#0C0E10']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.heroEyebrow}>INDEPENDENT STOREFRONTS · VERIFIED SELLERS</Text>
          <Text style={styles.heroTitle}>Discover independent stores &amp; curated goods</Text>
          <View style={styles.heroTrustRow}>
            <View style={styles.heroTrustItem}>
              <ShieldCheck size={13} color="#A7C4B5" />
              <Text style={styles.heroTrustText}>Buyer protection on every order</Text>
            </View>
            <View style={styles.heroTrustItem}>
              <Sparkles size={13} color="#A7C4B5" />
              <Text style={styles.heroTrustText}>AI-powered product search</Text>
            </View>
          </View>
          <View style={styles.searchBar}>
            <Search size={18} color={COLORS.inkMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products, brands, or services..."
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              onSubmitEditing={() => navigation.navigate('Search', { q: query.trim() || undefined })}
            />
            <PressableScale
              style={styles.searchBtn}
              onPress={() => navigation.navigate('Search', { q: query.trim() || undefined })}
              accessibilityRole="button"
              accessibilityLabel="Search"
            >
              <Text style={styles.searchBtnText}>Search</Text>
            </PressableScale>
          </View>
        </View>

        <Reveal index={0}>
          <SectionHeader
            title={`${BUSINESS_TAXONOMY.length} Business Verticals`}
            actionLabel="Explore All"
            onAction={() => navigation.navigate('Search', {})}
          />
        </Reveal>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 22 }}>
          {BUSINESS_TAXONOMY.map((cat, i) => (
            <Reveal key={cat.id} index={i + 1}>
              <PressableScale
                style={styles.catChip}
                onPress={() => navigation.navigate('Search', { categoryId: cat.id })}
              >
                <Text style={styles.catChipText}>{cat.name}</Text>
              </PressableScale>
            </Reveal>
          ))}
        </ScrollView>

        {user && recentlyViewed.length > 0 && (
          <View style={{ marginBottom: 22 }}>
            <Reveal index={1}>
              <SectionHeader
                title="Recently Viewed"
                subtitle="Pick up where you left off"
                actionLabel="Browse All"
                onAction={() => navigation.navigate('Search', {})}
              />
            </Reveal>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {recentlyViewed.map((prod, i) => (
                <Reveal key={prod.id} index={i + 1}>
                  <ProductCard
                    product={prod}
                    compact
                    isWishlisted={wishlistIds.includes(prod.id)}
                    isCompared={compareIds.includes(prod.id)}
                    onToggleWishlist={() => void toggleWishlist(prod.id)}
                    onToggleCompare={() => toggleCompare(prod.id)}
                    onPress={() =>
                      navigation.navigate('ProductDetail', {
                        idOrSlug: prod.slug || prod.id,
                        storeSlug: prod.storeSlug,
                      })
                    }
                  />
                </Reveal>
              ))}
            </ScrollView>
          </View>
        )}

        <Reveal index={2}>
          <SectionHeader
            title="Featured Storefronts"
            subtitle="Visit custom-designed brand websites"
            actionLabel="All Stores"
            onAction={() => {
              const parent = navigation.getParent();
              parent?.navigate('StoresTab');
            }}
          />
        </Reveal>
        {data?.featuredStores.length ? (
          data.featuredStores.slice(0, 4).map((store, i) => (
            <Reveal key={store.id} index={i + 1}>
              <StoreCard
                store={store}
                onVisit={() =>
                  navigation.navigate('Storefront', { slug: store.slug, storeId: store.id })
                }
              />
            </Reveal>
          ))
        ) : (
          <EmptyView title="No featured stores yet" />
        )}

        <View style={{ marginTop: 10 }}>
          <Reveal index={1}>
            <SectionHeader
              title="Trending Now"
              actionLabel="See All"
              onAction={() => navigation.navigate('Search', { sort: 'best_selling' })}
            />
          </Reveal>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 22 }}>
            {(data?.trendingProducts ?? []).map((prod, i) => (
              <Reveal key={prod.id} index={i + 1}>
                <ProductCard
                  product={prod}
                  compact
                  isWishlisted={wishlistIds.includes(prod.id)}
                  isCompared={compareIds.includes(prod.id)}
                  onToggleWishlist={user ? () => void toggleWishlist(prod.id) : undefined}
                  onToggleCompare={() => toggleCompare(prod.id)}
                  onPress={() =>
                    navigation.navigate('ProductDetail', {
                      idOrSlug: prod.slug || prod.id,
                      storeSlug: prod.storeSlug,
                    })
                  }
                />
              </Reveal>
            ))}
          </ScrollView>
        </View>

        <Reveal index={1}>
          <SectionHeader
            title="Best Sellers"
            actionLabel="Filter"
            onAction={() => navigation.navigate('Search', { sort: 'top_rated' })}
          />
        </Reveal>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 24 }}>
          {(data?.bestSellingProducts ?? []).map((prod, i) => (
            <Reveal key={prod.id} index={i + 1}>
              <ProductCard
                product={prod}
                compact
                isWishlisted={wishlistIds.includes(prod.id)}
                isCompared={compareIds.includes(prod.id)}
                onToggleWishlist={user ? () => void toggleWishlist(prod.id) : undefined}
                onToggleCompare={() => toggleCompare(prod.id)}
                onPress={() =>
                  navigation.navigate('ProductDetail', {
                    idOrSlug: prod.slug || prod.id,
                    storeSlug: prod.storeSlug,
                  })
                }
              />
            </Reveal>
          ))}
        </ScrollView>
      </ScrollView>

      {compareIds.length >= 2 && (
        <View style={styles.compareBar}>
          <Scale size={16} color="#FFFFFF" />
          <Text style={styles.compareText}>{compareIds.length} products selected</Text>
          <TouchableOpacity
            style={styles.compareGo}
            onPress={() => navigation.navigate('Compare', { productIds: compareIds })}
          >
            <Text style={styles.compareGoText}>Compare</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clearCompare}>
            <Text style={{ color: '#CBD5E1', fontSize: 12 }}>Clear</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 90 },
  heroBanner: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.lg,
    padding: 18,
    marginBottom: 20,
    gap: 10,
    overflow: 'hidden',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#CBD5E1',
  },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#FFFFFF', lineHeight: 28 },
  heroTrustRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  heroTrustItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroTrustText: { fontSize: 11, color: '#A7C4B5', fontWeight: '500' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
    marginTop: 4,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.ink, paddingVertical: 6 },
  searchBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.sm,
  },
  searchBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  catChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.sm,
    marginRight: 8,
  },
  catChipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  compareBar: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    backgroundColor: COLORS.ink,
    borderRadius: RADII.md,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  compareText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', flex: 1 },
  compareGo: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  compareGoText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
});
