import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { EmptyView, ErrorView, StoreCard } from '../components/UIKit';
import { PressableScale, Reveal, StoreCardSkeleton } from '../components/Motion';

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
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (categoryId) params.set('categoryId', categoryId);
        if (subcategoryId) params.set('subcategoryId', subcategoryId);
        if (minRating != null) params.set('minRating', String(minRating));
        params.set('sort', sort);
        params.set('limit', '30');
        const { data } = await apiGet<StoreDTO[]>(`/stores?${params.toString()}`);
        setStores(data ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load stores');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [q, categoryId, subcategoryId, minRating, sort]
  );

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
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => void loadStores()}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {(['featured', 'top_rated', 'most_followed', 'best_selling', 'newest'] as const).map((s) => (
            <PressableScale
              key={s}
              style={[styles.chip, sort === s ? styles.chipActive : null]}
              onPress={() => setSort(s)}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, sort === s ? { color: '#FFFFFF' } : null]}>
                {s.replace('_', ' ')}
              </Text>
            </PressableScale>
          ))}
          {MIN_RATINGS.map((mr) => {
            const active = minRating === mr.value;
            return (
              <PressableScale
                key={mr.label}
                style={[styles.chip, active ? styles.chipActive : null]}
                onPress={() => setMinRating(mr.value)}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                  {mr.label}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          <PressableScale
            style={[styles.chip, !categoryId ? styles.chipActive : null]}
            onPress={() => {
              setCategoryId(undefined);
              setSubcategoryId(undefined);
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, !categoryId ? { color: '#FFFFFF' } : null]}>All Verticals</Text>
          </PressableScale>
          {BUSINESS_TAXONOMY.map((c) => (
            <PressableScale
              key={c.id}
              style={[styles.chip, categoryId === c.id ? styles.chipActive : null]}
              onPress={() => {
                setCategoryId(categoryId === c.id ? undefined : c.id);
                setSubcategoryId(undefined);
              }}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, categoryId === c.id ? { color: '#FFFFFF' } : null]}>
                {c.name}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
        {activeCategory && activeCategory.subcategories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            <PressableScale
              style={[styles.chip, !subcategoryId ? styles.chipActive : null]}
              onPress={() => setSubcategoryId(undefined)}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, !subcategoryId ? { color: '#FFFFFF' } : null]}>
                All Subcategories
              </Text>
            </PressableScale>
            {activeCategory.subcategories.map((sub) => (
              <PressableScale
                key={sub.id}
                style={[styles.chip, subcategoryId === sub.id ? styles.chipActive : null]}
                onPress={() => setSubcategoryId(subcategoryId === sub.id ? undefined : sub.id)}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, subcategoryId === sub.id ? { color: '#FFFFFF' } : null]}>
                  {sub.name}
                </Text>
              </PressableScale>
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
            <Reveal index={index + 1}>
              <StoreCard
                store={item}
                isFollowing={followedStoreIds.includes(item.id)}
                onToggleFollow={user ? () => void toggleFollowStore(item.id) : undefined}
                onVisit={() =>
                  navigation.navigate('Storefront', { slug: item.slug, storeId: item.id })
                }
              />
            </Reveal>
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
});
