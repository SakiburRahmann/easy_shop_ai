import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Search as SearchIcon, Store as StoreIcon, X } from 'lucide-react-native';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';
import type { MarketplaceStackParamList, RootTabParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  buildMobileFacetsQuery,
  buildMobileSearchQuery,
  buildSemanticFallbackNotice,
  formatFacetCountLabel,
  formatPriceBucketLabel,
  isSemanticFallbackResults,
  shouldFetchSuggestions,
  type ProductFacetsResponse,
  type SearchSuggestResponse,
} from '../lib/search-helpers';
import {
  appendPageById,
  computeHasMore,
  SEARCH_PAGE_SIZE,
} from '../lib/list-pagination';
import { sanitizePriceFilterCents } from '../lib/search-filters';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { EmptyView, ErrorView, ProductCard } from '../components/UIKit';
import { ProductCardSkeleton } from '../components/Skeletons';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Search'>;

const FALLBACK_PRICE_CAPS = [
  { label: 'Any Price', minPriceCents: undefined, maxPriceCents: undefined },
  { label: 'Under $50', minPriceCents: undefined, maxPriceCents: 5000 },
  { label: 'Under $100', minPriceCents: undefined, maxPriceCents: 10000 },
  { label: 'Under $250', minPriceCents: undefined, maxPriceCents: 25000 },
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
  const [minPriceCents, setMinPriceCents] = useState<number | undefined>(undefined);
  // Route params can come from Platform AI actions, deep links and push links:
  // sanitize price bounds at the boundary so a zero/invalid bound (the PR #307
  // planner-bug class) reads as "no filter" instead of an eternally-empty page.
  const [maxPriceCents, setMaxPriceCents] = useState<number | undefined>(
    sanitizePriceFilterCents(route.params?.maxPriceCents)
  );
  const [minRating, setMinRating] = useState<number | undefined>(undefined);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [semanticNotice, setSemanticNotice] = useState<string | null>(null);
  const [facets, setFacets] = useState<ProductFacetsResponse | null>(null);
  const [suggestions, setSuggestions] = useState<SearchSuggestResponse | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Infinite scroll: the API always answers with a PaginatedMeta envelope —
  // page 2+ was never requested before, silently truncating catalogs to the
  // first page for shoppers (mobile lane, 2026-12-27).
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const pageRef = useRef(1);
  const listSeqRef = useRef(0);
  const suggestSeqRef = useRef(0);

  useEffect(() => {
    setQ(route.params?.q ?? '');
    setCategoryId(route.params?.categoryId);
    setSubcategoryId(undefined);
    setMinPriceCents(undefined);
    setMaxPriceCents(sanitizePriceFilterCents(route.params?.maxPriceCents));
    if (route.params?.sort) setSort(route.params.sort);
  }, [route.params]);

  const activeCategory = BUSINESS_TAXONOMY.find((c) => c.id === categoryId);

  // Every page (1 or N) repeats the same filter bundle; memoizing it keeps
  // fetchProductsAndFacets and loadMore in lockstep instead of drifting.
  const searchFilters = useMemo(
    () => ({ q, categoryId, subcategoryId, fulfillmentType, minPriceCents, maxPriceCents, minRating, sort }),
    [q, categoryId, subcategoryId, fulfillmentType, minPriceCents, maxPriceCents, minRating, sort]
  );

  const fetchProductsAndFacets = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      const seq = ++listSeqRef.current;
      try {
        const searchQs = buildMobileSearchQuery({
          ...searchFilters,
          limit: SEARCH_PAGE_SIZE,
          page: 1,
        });
        const facetsQs = buildMobileFacetsQuery({
          q: searchFilters.q,
          fulfillmentType: searchFilters.fulfillmentType,
          minPriceCents: searchFilters.minPriceCents,
          maxPriceCents: searchFilters.maxPriceCents,
          minRating: searchFilters.minRating,
        });
        const [prodRes, facetsRes] = await Promise.all([
          apiGet<ProductDTO[]>(`/products?${searchQs}`),
          apiGet<ProductFacetsResponse>(
            facetsQs ? `/products/facets?${facetsQs}` : '/products/facets'
          ).catch(() => null),
        ]);
        if (seq !== listSeqRef.current) return; // superseded — discard stale page
        const list = prodRes.data ?? [];
        setProducts(appendPageById([], list).items);
        pageRef.current = 1;
        setHasMore(computeHasMore(prodRes.meta, list.length));
        setMoreError(false);
        setSemanticNotice(
          isSemanticFallbackResults(searchFilters.q, prodRes.meta)
            ? buildSemanticFallbackNotice(searchFilters.q)
            : null
        );
        if (facetsRes?.data) {
          setFacets(facetsRes.data);
        }
      } catch (err) {
        if (seq !== listSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Search failed');
      } finally {
        if (seq === listSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [searchFilters]
  );

  const loadMore = useCallback(async () => {
    if (loading || refreshing || loadingMore || !hasMore || error) return;
    setLoadingMore(true);
    setMoreError(false);
    const seq = ++listSeqRef.current;
    try {
      const searchQs = buildMobileSearchQuery({
        ...searchFilters,
        limit: SEARCH_PAGE_SIZE,
        page: pageRef.current + 1,
      });
      const { data, meta } = await apiGet<ProductDTO[]>(`/products?${searchQs}`);
      if (seq !== listSeqRef.current) return; // a fresh page-1 load superseded this
      const incoming = data ?? [];
      const { items, added } = appendPageById(products, incoming);
      setProducts(items);
      pageRef.current = Math.max(1, Math.trunc(meta?.page ?? pageRef.current + 1) || pageRef.current + 1);
      // A page that replays entirely (added === 0) means offset drift — stop
      // instead of re-fetching the same rows forever.
      setHasMore(added > 0 ? computeHasMore(meta, incoming.length) : false);
    } catch {
      if (seq === listSeqRef.current) setMoreError(true);
    } finally {
      if (seq === listSeqRef.current) setLoadingMore(false);
    }
  }, [loading, refreshing, loadingMore, hasMore, error, products, searchFilters]);

  useEffect(() => {
    void fetchProductsAndFacets(false);
  }, [fetchProductsAndFacets]);

  useEffect(() => {
    if (!shouldFetchSuggestions(q) || !suggestOpen) {
      if (!shouldFetchSuggestions(q)) setSuggestions(null);
      return;
    }
    const reqId = ++suggestSeqRef.current;
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ q: q.trim(), limit: '5' }).toString();
      void apiGet<SearchSuggestResponse>(`/search/suggest?${qs}`)
        .then(({ data }) => {
          if (suggestSeqRef.current === reqId) {
            setSuggestions(data);
          }
        })
        .catch(() => {
          // Autocomplete failures should never interrupt typing
        });
    }, 220);
    return () => clearTimeout(timer);
  }, [q, suggestOpen]);

  function resetAllFilters() {
    setQ('');
    setCategoryId(undefined);
    setSubcategoryId(undefined);
    setFulfillmentType(undefined);
    setMinPriceCents(undefined);
    setMaxPriceCents(undefined);
    setMinRating(undefined);
    setSuggestOpen(false);
  }

  const priceBucketChips =
    facets && facets.priceBuckets.length > 0
      ? facets.priceBuckets
          .filter((b) => b.count > 0 || (minPriceCents === b.minPriceCents && maxPriceCents === b.maxPriceCents))
          .map((b) => ({
            key: b.label,
            label: formatFacetCountLabel(formatPriceBucketLabel(b), b.count),
            minPriceCents: b.minPriceCents,
            maxPriceCents: b.maxPriceCents ?? undefined,
          }))
      : FALLBACK_PRICE_CAPS.slice(1).map((c) => ({
          key: c.label,
          label: c.label,
          minPriceCents: c.minPriceCents,
          maxPriceCents: c.maxPriceCents,
        }));

  const hasSuggestions =
    suggestOpen &&
    suggestions &&
    (suggestions.products.length > 0 || suggestions.stores.length > 0);

  return (
    <View style={styles.screen}>
      <View style={styles.topFilters}>
        <View style={styles.searchBar}>
          <SearchIcon size={16} color={COLORS.inkMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search products, tags, brands..."
            value={q}
            onFocus={() => setSuggestOpen(true)}
            onChangeText={(txt) => {
              setQ(txt);
              setSuggestOpen(true);
            }}
            returnKeyType="search"
            onSubmitEditing={() => {
              setSuggestOpen(false);
              void fetchProductsAndFacets(false);
            }}
          />
          {q ? (
            <TouchableOpacity
              onPress={() => {
                setQ('');
                setSuggestions(null);
                setSuggestOpen(false);
              }}
              accessibilityLabel="Clear search query"
            >
              <X size={16} color={COLORS.inkMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {hasSuggestions && suggestions && (
          <View style={styles.suggestCard}>
            <View style={styles.suggestHead}>
              <Text style={styles.suggestHeadText}>Instant Suggestions</Text>
              <TouchableOpacity onPress={() => setSuggestOpen(false)}>
                <Text style={styles.suggestDismiss}>Dismiss</Text>
              </TouchableOpacity>
            </View>
            {suggestions.products.map((hit) => (
              <TouchableOpacity
                key={hit.id}
                style={styles.suggestRow}
                onPress={() => {
                  setSuggestOpen(false);
                  navigation.navigate('ProductDetail', {
                    idOrSlug: hit.slug || hit.id,
                    storeSlug: hit.storeSlug,
                  });
                }}
              >
                {hit.image ? (
                  <Image source={{ uri: hit.image }} style={styles.suggestThumb} />
                ) : (
                  <View style={[styles.suggestThumb, styles.suggestInitial]}>
                    <Text style={styles.suggestInitialText}>
                      {hit.title.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.suggestTitle} numberOfLines={1}>
                    {hit.title}
                  </Text>
                  <Text style={styles.suggestMeta} numberOfLines={1}>
                    {hit.storeName || hit.brand || 'Marketplace'}
                  </Text>
                </View>
                <Text style={styles.suggestPrice}>{formatMoney(hit.priceCents)}</Text>
              </TouchableOpacity>
            ))}
            {suggestions.stores.map((st) => (
              <TouchableOpacity
                key={st.id}
                style={styles.suggestRow}
                onPress={() => {
                  setSuggestOpen(false);
                  const root = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
                  root?.navigate('StoresTab', {
                    screen: 'Storefront',
                    params: { slug: st.slug, storeId: st.id },
                  });
                }}
              >
                <View style={[styles.suggestThumb, styles.suggestInitial]}>
                  <StoreIcon size={15} color={COLORS.inkSoft} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.suggestTitle} numberOfLines={1}>
                    {st.name}
                  </Text>
                  <Text style={styles.suggestMeta} numberOfLines={1}>
                    Storefront · {st.productCount} products
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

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
              onPress={() => setFulfillmentType(fulfillmentType === ft ? undefined : ft)}
            >
              <Text style={[styles.chipText, fulfillmentType === ft ? { color: '#FFFFFF' } : null]}>
                {ft}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[
              styles.chip,
              minPriceCents === undefined && maxPriceCents === undefined ? styles.chipActive : null,
            ]}
            onPress={() => {
              setMinPriceCents(undefined);
              setMaxPriceCents(undefined);
            }}
          >
            <Text
              style={[
                styles.chipText,
                minPriceCents === undefined && maxPriceCents === undefined
                  ? { color: '#FFFFFF' }
                  : null,
              ]}
            >
              Any Price
            </Text>
          </TouchableOpacity>
          {priceBucketChips.map((cap) => {
            const active =
              minPriceCents === cap.minPriceCents && maxPriceCents === cap.maxPriceCents;
            return (
              <TouchableOpacity
                key={cap.key}
                style={[styles.chip, active ? styles.chipActive : null]}
                onPress={() => {
                  if (active) {
                    setMinPriceCents(undefined);
                    setMaxPriceCents(undefined);
                  } else {
                    setMinPriceCents(cap.minPriceCents);
                    setMaxPriceCents(cap.maxPriceCents);
                  }
                }}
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
          {BUSINESS_TAXONOMY.map((cat) => {
            const catCount = facets?.categories[cat.id];
            return (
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
                  {formatFacetCountLabel(cat.name, catCount)}
                </Text>
              </TouchableOpacity>
            );
          })}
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
                  {formatFacetCountLabel(sub.name, facets?.subcategories[sub.id])}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {facets && facets.brands.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {facets.brands.map((b) => {
              const active = q.trim().toLowerCase() === b.brand.toLowerCase();
              return (
                <TouchableOpacity
                  key={b.brand}
                  style={[styles.chip, active ? styles.chipActive : null]}
                  onPress={() => {
                    setSuggestOpen(false);
                    setQ(active ? '' : b.brand);
                  }}
                >
                  <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                    {formatFacetCountLabel(b.brand, b.count)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {loading && !refreshing ? (
        <FlatList
          data={Array.from({ length: 6 })}
          numColumns={2}
          keyExtractor={(_, i) => `skel-${i}`}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          scrollEnabled={false}
          renderItem={() => <ProductCardSkeleton />}
        />
      ) : error ? (
        <ErrorView message={error} onRetry={() => void fetchProductsAndFacets(false)} />
      ) : (
        <FlatList
          data={products}
          numColumns={2}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchProductsAndFacets(true)}
            />
          }
          ListHeaderComponent={
            semanticNotice ? (
              <View style={styles.semanticNotice}>
                <Text style={styles.semanticNoticeText}>{semanticNotice}</Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerRow} accessibilityLabel="Loading more products">
                <ActivityIndicator size="small" color={COLORS.inkMuted} />
              </View>
            ) : moreError ? (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Couldn't load more products.</Text>
                <TouchableOpacity
                  onPress={() => void loadMore()}
                  accessibilityLabel="Retry loading more products"
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryTxt}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <EmptyView
              title="No matching products"
              subtitle="Try adjusting your category, price range, rating, or search query."
              actionLabel="Reset Filters"
              onAction={resetAllFilters}
            />
          }
          renderItem={({ item, index }) => (
            <ProductCard
              product={item}
              index={index}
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
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14, color: COLORS.ink },
  suggestCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 8,
    gap: 6,
  },
  suggestHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingBottom: 2,
  },
  suggestHeadText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkMuted,
    textTransform: 'uppercase',
  },
  suggestDismiss: { fontSize: 11, fontWeight: '600', color: COLORS.primary },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  suggestThumb: { width: 34, height: 34, borderRadius: RADII.sm, backgroundColor: COLORS.surfaceAlt },
  suggestInitial: { alignItems: 'center', justifyContent: 'center' },
  suggestInitialText: { fontSize: 13, fontWeight: '700', color: COLORS.inkSoft },
  suggestTitle: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  suggestMeta: { fontSize: 11, color: COLORS.inkMuted },
  suggestPrice: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  chips: { gap: 7, paddingRight: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  chipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.ink, textTransform: 'capitalize' },
  semanticNotice: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  semanticNoticeText: { fontSize: 13, color: COLORS.inkSoft, lineHeight: 18 },
  footerRow: { paddingVertical: 16, alignItems: 'center', gap: 6 },
  footerText: { fontSize: 12, color: COLORS.inkMuted },
  retryBtn: { paddingHorizontal: 14, paddingVertical: 7 },
  retryTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
});
