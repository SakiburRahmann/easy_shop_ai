import React, { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ProductDTO } from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { EmptyView, ErrorView, LoadingView } from '../components/UIKit';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Compare'>;

export function CompareScreen({ route, navigation }: Props) {
  const { productIds } = route.params;
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCompare = useCallback(() => {
    if (productIds.length < 2) {
      setProducts([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    apiGet<{ products: ProductDTO[] }>(`/products/compare?ids=${encodeURIComponent(productIds.slice(0, 4).join(','))}`)
      .then((res) => setProducts(res.data?.products ?? []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to compare products'))
      .finally(() => setLoading(false));
  }, [productIds]);

  useEffect(() => {
    loadCompare();
  }, [loadCompare]);

  if (loading) return <LoadingView label="Loading product comparison..." />;
  if (error) return <ErrorView message={error} onRetry={loadCompare} />;
  if (products.length < 2) {
    return (
      <EmptyView
        title="Select 2–4 products to compare"
        subtitle="Tap the Compare icon on at least two products to inspect specs side by side."
        actionLabel="Browse Products"
        onAction={() => navigation.navigate('Home')}
      />
    );
  }

  const specKeys = Array.from(
    new Set(products.flatMap((p) => Object.keys(p.specs || {})))
  ).slice(0, 8);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {products.map((p) => (
            <View key={p.id} style={styles.col}>
              <Image
                source={{
                  uri:
                    p.images[0] ||
                    'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
                }}
                style={styles.img}
              />
              <Text style={styles.title} numberOfLines={2}>
                {p.title}
              </Text>
              <Text style={styles.price}>{formatMoney(p.priceCents)}</Text>
              <View style={styles.row}>
                <Text style={styles.lbl}>Rating</Text>
                <Text style={styles.val}>
                  {p.ratingAvg.toFixed(1)} ★ ({p.ratingCount})
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.lbl}>Brand</Text>
                <Text style={styles.val}>{p.brand || '—'}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.lbl}>Type</Text>
                <Text style={styles.val}>{p.fulfillmentType}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.lbl}>Stock</Text>
                <Text style={styles.val}>
                  {p.trackInventory ? (p.stockQty > 0 ? `${p.stockQty} left` : 'Out of stock') : 'In stock'}
                </Text>
              </View>
              {specKeys.map((k) => (
                <View key={k} style={styles.row}>
                  <Text style={styles.lbl}>{k}</Text>
                  <Text style={styles.val}>{p.specs?.[k] || '—'}</Text>
                </View>
              ))}
              <TouchableOpacity
                style={styles.viewBtn}
                onPress={() => navigation.navigate('ProductDetail', { idOrSlug: p.slug || p.id })}
              >
                <Text style={styles.viewBtnText}>Open Product</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  col: {
    width: 210,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  img: { width: '100%', height: 140, borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.ink, minHeight: 40 },
  price: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  row: {
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  lbl: { fontSize: 12, color: COLORS.inkMuted, fontWeight: '600' },
  val: { fontSize: 12, color: COLORS.ink, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  viewBtn: {
    marginTop: 6,
    backgroundColor: COLORS.ink,
    paddingVertical: 10,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  viewBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
});
