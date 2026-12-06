import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Search as SearchIcon } from 'lucide-react-native';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';
import { EmptyView, ErrorView, LoadingView, ProductCard } from '../components/UIKit';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Search'>;

const PRICE_CAPS = [
  { label: 'Any Price', cents: undefined },
  { label: 'Under $50', cents: 5000 },
  { label: 'Under $100', cents: 10000 },
  { label: 'Under $250', cents: 25000 },
] as const;

const MIN_RATINGS = [
  { label: 'Any Rating', value: undefined },
  { label: '4.0 & up', value: 4 },
  { label: '4.5 & up', value: 4.5 },
] as const;

export function SearchScreen({ navigation, route }: Props) {
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist, compareIds, toggleCompare } = useCart();
  const [q, setQ] = useState(route.params?.q ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(route.params?.categoryId);
  const [subcategoryId, setSubcategoryId] = useState<string | undefined>(undefined);
  const [fulfillmentType, setFulfillmentType] = useState<string | undefined>(undefined);
  const [sort, setSort] = useState<string>(route.params?.sort ?? 'relevance');
  const [maxPriceCents, setMaxPriceCents] = useState<number | undefined>(
    route.params?.maxPriceCents
  );
  const [minRating, setMinRating] = useState<number | undefined>(undefined);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQ(route.params?.q ?? '');
    setCategoryId(route.params?.categoryId);
    setSubcategoryId(undefined);
    setMaxPriceCents(route.params?.maxPriceCents);
    if (route.params?.sort) setSort(route.params.sort);
  }, [route.params]);

  const activeCategory = BUSINESS_TAXONOMY.find((c) => c.id === categoryId);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (categoryId) params.set('categoryId', categoryId);
      if (subcategoryId) params.set('subcategoryId', subcategoryId);
      if (fulfillmentType) params.set('fulfillmentType', fulfillmentType);
      if (maxPriceCents != null) params.set('maxPriceCents', String(maxPriceCents));
      if (minRating != null) params.set('minRating', String(minRating));
      if (sort) params.set('sort', sort);
      params.set('limit', '30');

      const { data } = await apiGet<ProductDTO[]>(`/products?${params.toString()}`);
      setProducts(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  }, [q, categoryId, subcategoryId, fulfillmentType, maxPriceCents, minRating, sort]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  return (
    <View style={styles.screen}>
      <View style={styles.topFilters}>
        <View style={styles.searchBar}>
          <SearchIcon size={16} color={COLORS.inkMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search products, tags, brands..."
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => void fetchProducts()}
          />
          {q ? (
            <TouchableOpacity onPress={() => setQ('')}>
              <Text style={{ color: COLORS.inkMuted, fontSize: 12 }}>Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {(['relevance', 'best_selling', 'price_asc', 'price_desc', 'top_rated', 'newest'] as const).map((s) => (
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
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <TouchableOpacity
            style={[styles.chip, !fulfillmentType ? styles.chipActive : null]}
            onPress={() => setFulfillmentType(undefined)}
          >
            <Text style={[styles.chipText, !fulfillmentType ? { color: '#FFFFFF' } : null]}>
              All Types
            </Text>
          </TouchableOpacity>
          {(['physical', 'digital', 'service'] as const).map((ft) => (
            <TouchableOpacity
              key={ft}
              style={[styles.chip, fulfillmentType === ft ? styles.chipActive : null]}
              onPress={() => setFulfillmentType(ft)}
            >
              <Text style={[styles.chipText, fulfillmentType === ft ? { color: '#FFFFFF' } : null]}>
                {ft}
              </Text>
            </TouchableOpacity>
          ))}
          {PRICE_CAPS.map((cap) => {
            const active = maxPriceCents === cap.cents;
            return (
              <TouchableOpacity
                key={cap.label}
                style={[styles.chip, active ? styles.chipActive : null]}
                onPress={() => setMaxPriceCents(cap.cents)}
              >
                <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                  {cap.label}
                </Text>
              </TouchableOpacity>
            );
          })}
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

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <TouchableOpacity
            style={[styles.chip, !categoryId ? styles.chipActive : null]}
            onPress={() => {
              setCategoryId(undefined);
              setSubcategoryId(undefined);
            }}
          >
            <Text style={[styles.chipText, !categoryId ? { color: '#FFFFFF' } : null]}>
              All Categories
            </Text>
          </TouchableOpacity>
          {BUSINESS_TAXONOMY.map((cat) => (
            <TouchableOpacity
              key={cat.id}
              style={[styles.chip, categoryId === cat.id ? styles.chipActive : null]}
              onPress={() => {
                const next = categoryId === cat.id ? undefined : cat.id;
                setCategoryId(next);
                setSubcategoryId(undefined);
              }}
            >
              <Text style={[styles.chipText, categoryId === cat.id ? { color: '#FFFFFF' } : null]}>
                {cat.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {activeCategory && activeCategory.subcategories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <TouchableOpacity
              style={[styles.chip, !subcategoryId ? styles.chipActive : null]}
              onPress={() => setSubcategoryId(undefined)}
            >
              <Text style={[styles.chipText, !subcategoryId ? { color: '#FFFFFF' } : null]}>
                All {activeCategory.name}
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

      {loading ? (
        <LoadingView label="Searching catalog..." />
      ) : error ? (
        <ErrorView message={error} onRetry={() => void fetchProducts()} />
      ) : (
        <FlatList
          data={products}
          numColumns={2}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          ListEmptyComponent={
            <EmptyView
              title="No matching products"
              subtitle="Try adjusting your category, price cap, rating, or search query."
              actionLabel="Reset Filters"
              onAction={() => {
                setQ('');
                setCategoryId(undefined);
                setSubcategoryId(undefined);
                setFulfillmentType(undefined);
                setMaxPriceCents(undefined);
                setMinRating(undefined);
              }}
            />
          }
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              isWishlisted={wishlistIds.includes(item.id)}
              isCompared={compareIds.includes(item.id)}
              onToggleWishlist={user ? () => void toggleWishlist(item.id) : undefined}
              onToggleCompare={() => toggleCompare(item.id)}
              onPress={() =>
                navigation.navigate('ProductDetail', {
                  idOrSlug: item.slug || item.id,
                  storeSlug: item.storeSlug,
                })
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
  topFilters: {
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
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14, color: COLORS.ink },
  chips: { gap: 8 },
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
