import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Search } from 'lucide-react-native';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';
import type { StoresStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';
import { appendPageById, computeHasMore, STORES_PAGE_SIZE } from '../lib/list-pagination';
import { EmptyView, ErrorView, StoreCard } from '../components/UIKit';
import { StoreCardSkeleton } from '../components/Skeletons';

type Props = NativeStackScreenProps<StoresStackParamList, 'StoresDirectory'>;

const MIN_RATINGS = [
  { label: 'Any Rating', value: undefined },
  { label: '4.0 & up', value: 4 },
  { label: '4.5 & up', value: 4.5 },
] as const;

export function StoresDirectoryScreen({ navigation, route }: Props) {
  const { user } = useAuth();
  const { followedStoreIds, toggleFollowStore } = useCart();
  const [q, setQ] = useState(route.params?.q ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(route.params?.categoryId);
  const [subcategoryId, setSubcategoryId] = useState<string | undefined>(undefined);
  const [minRating, setMinRating] = useState<number | undefined>(undefined);
  const [sort, setSort] = useState<string>(route.params?.sort ?? 'featured');
  const [stores, setStores] = useState<StoreDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Infinite scroll state. listSeqRef is the request generation: any new
  // filter load / pull-refresh / submit bumps it and supersedes in-flight
  // page appends, so a stale response can never append into a filtered-out
  // list. pageRef advances only on a successful append so Retry refetches
  // the exact page that failed.
  const listSeqRef = useRef(0);
  const pageRef = useRef(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  useEffect(() => {
    if (route.params?.q !== undefined) setQ(route.params.q);
    if (route.params?.categoryId !== undefined) {
      setCategoryId(route.params.categoryId);
      setSubcategoryId(undefined);
    }
    if (route.params?.sort !== undefined) setSort(route.params.sort);
  }, [route.params]);

  const activeCategory = BUSINESS_TAXONOMY.find((c) => c.id === categoryId);

  const loadStores = useCallback(
    async (isRefresh = false) => {
      const seq = ++listSeqRef.current;
      pageRef.current = 1;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      setMoreError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (categoryId) params.set('categoryId', categoryId);
        if (subcategoryId) params.set('subcategoryId', subcategoryId);
        if (minRating != null) params.set('minRating', String(minRating));
        params.set('sort', sort);
        params.set('page', '1');
        params.set('limit', String(STORES_PAGE_SIZE));
        const { data, meta } = await apiGet<StoreDTO[]>(`/stores?${params.toString()}`);
        if (seq !== listSeqRef.current) return; // a newer load superseded this one
        setStores(data ?? []);
        setHasMore(computeHasMore(meta, (data ?? []).length));
      } catch (err) {
        if (seq !== listSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load stores');
        setHasMore(false);
      } finally {
        if (seq === listSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [q, categoryId, subcategoryId, minRating, sort]
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || refreshing || error || !hasMore) return;
    const seq = listSeqRef.current;
    const nextPage = pageRef.current + 1;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (categoryId) params.set('categoryId', categoryId);
      if (subcategoryId) params.set('subcategoryId', subcategoryId);
      if (minRating != null) params.set('minRating', String(minRating));
      params.set('sort', sort);
      params.set('page', String(nextPage));
      params.set('limit', String(STORES_PAGE_SIZE));
      const { data, meta } = await apiGet<StoreDTO[]>(`/stores?${params.toString()}`);
      if (seq !== listSeqRef.current) return; // a filter load superseded this append
      const rows = data ?? [];
      const { items, added } = appendPageById(stores, rows);
      if (added === 0) {
        // Offset drift: the server re-delivered only rows we already show.
        // Stop instead of looping on replays; pull-refresh re-syncs page 1.
        setHasMore(false);
        return;
      }
      pageRef.current = nextPage;
      setStores(items);
      setHasMore(computeHasMore(meta, rows.length));
    } catch (err) {
      if (seq !== listSeqRef.current) return;
      setMoreError(err instanceof Error ? err.message : 'Unable to load more stores');
      // pageRef stays on the last appended page — Retry refetches the same page.
    } finally {
      if (seq === listSeqRef.current) setLoadingMore(false);
    }
  }, [loadingMore, loading, refreshing, error, hasMore, q, categoryId, subcategoryId, minRating, sort, stores]);

  useEffect(() => {
    void loadStores();
  }, [loadStores]);

  return (
    <View style={styles.screen}>
      <View style={styles.filterHeader}>
        <View style={styles.searchBar}>
          <Search size={16} color={COLORS.inkMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search stores or products they sell..."
            placeholderTextColor={COLORS.inkMuted}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => void loadStores()}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {(['featured', 'top_rated', 'most_followed', 'best_selling', 'newest'] as const).map((s) => (
            <TouchableOpacity
              key={s}
              style={[styles.chip, sort === s ? styles.chipActive : null]}
              onPress={() => setSort(s)}
            >
              <Text style={[styles.chipText, sort === s ? { color: '#FFFFFF' } : null]}>
                {s.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
          {MIN_RATINGS.map((mr) => {
            const active = minRating === mr.value;
            return (
              <TouchableOpacity
                key={mr.label}
                style={[styles.chip, active ? styles.chipActive : null]}
                onPress={() => setMinRating(mr.value)}
              >
                <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                  {mr.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          <TouchableOpacity
            style={[styles.chip, !categoryId ? styles.chipActive : null]}
            onPress={() => {
              setCategoryId(undefined);
              setSubcategoryId(undefined);
            }}
          >
            <Text style={[styles.chipText, !categoryId ? { color: '#FFFFFF' } : null]}>All Verticals</Text>
          </TouchableOpacity>
          {BUSINESS_TAXONOMY.map((c) => (
            <TouchableOpacity
              key={c.id}
              style={[styles.chip, categoryId === c.id ? styles.chipActive : null]}
              onPress={() => {
                setCategoryId(categoryId === c.id ? undefined : c.id);
                setSubcategoryId(undefined);
              }}
            >
              <Text style={[styles.chipText, categoryId === c.id ? { color: '#FFFFFF' } : null]}>
                {c.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        {activeCategory && activeCategory.subcategories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            <TouchableOpacity
              style={[styles.chip, !subcategoryId ? styles.chipActive : null]}
              onPress={() => setSubcategoryId(undefined)}
            >
              <Text style={[styles.chipText, !subcategoryId ? { color: '#FFFFFF' } : null]}>
                All Subcategories
              </Text>
            </TouchableOpacity>
            {activeCategory.subcategories.map((sub) => (
              <TouchableOpacity
                key={sub.id}
                style={[styles.chip, subcategoryId === sub.id ? styles.chipActive : null]}
                onPress={() => setSubcategoryId(subcategoryId === sub.id ? undefined : sub.id)}
              >
                <Text style={[styles.chipText, subcategoryId === sub.id ? { color: '#FFFFFF' } : null]}>
                  {sub.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {loading && !stores.length ? (
        <View style={{ padding: 14 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <StoreCardSkeleton key={i} />
          ))}
        </View>
      ) : error ? (
        <ErrorView message={error} onRetry={() => void loadStores()} />
      ) : (
        <FlatList
          data={stores}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ padding: 14 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void loadStores(true)} />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            moreError ? (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>{moreError}</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={() => void loadMore()}>
                  <Text style={styles.retryTxt}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : loadingMore ? (
              <View style={styles.footerRow}>
                <ActivityIndicator size="small" color={COLORS.inkMuted} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyView
              title="No stores found"
              subtitle="Try another category, rating filter, or search term."
              actionLabel="Reset"
              onAction={() => {
                setQ('');
                setCategoryId(undefined);
                setSubcategoryId(undefined);
                setMinRating(undefined);
              }}
            />
          }
          renderItem={({ item, index }) => (
            <StoreCard
              store={item}
              index={index}
              isFollowing={followedStoreIds.includes(item.id)}
              onToggleFollow={user ? () => void toggleFollowStore(item.id) : undefined}
              onVisit={() =>
                navigation.navigate('Storefront', { slug: item.slug, storeId: item.id })
              }
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  filterHeader: {
    backgroundColor: COLORS.surface,
    padding: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14, color: COLORS.ink },
  row: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  chipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.ink, textTransform: 'capitalize' },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  footerText: { fontSize: 13, color: COLORS.inkMuted },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  retryTxt: { fontSize: 13, fontWeight: '700', color: COLORS.accent },
});
