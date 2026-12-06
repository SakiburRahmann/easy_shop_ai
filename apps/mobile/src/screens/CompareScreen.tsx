import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ProductDTO } from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useCart } from '../context/CartContext';
import { canQuickAddProduct, computePercentOff } from '../lib/mobile-ux-helpers';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, EmptyView, ErrorView, LoadingView } from '../components/UIKit';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Compare'>;

export function CompareScreen({ route, navigation }: Props) {
  const { productIds } = route.params;
  const { addItem, toggleCompare } = useCart();
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (productIds.length < 2) {
      // Fewer than two picks: nothing meaningful to compare yet.
      setProducts([]);
      setError(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<{ products: ProductDTO[] }>(`/products/compare?ids=${encodeURIComponent(productIds.slice(0, 4).join(','))}`)
      .then((res) => {
        if (active) setProducts(res.data?.products ?? []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to compare products');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productIds]);

  async function handleAddToCart(p: ProductDTO) {
    const status = canQuickAddProduct(p);
    if (status.reason === 'choose_options') {
      navigation.navigate('ProductDetail', { idOrSlug: p.slug || p.id, storeSlug: p.storeSlug });
      return;
    }
    if (!status.allowed || addingId) return;
    setAddingId(p.id);
    try {
      await addItem({ productId: p.id, quantity: 1 });
      Alert.alert('Added to cart', `${p.title} has been added to your cart.`);
    } catch (err) {
      Alert.alert('Could not add', err instanceof Error ? err.message : 'Unable to add product to cart');
    } finally {
      setAddingId(null);
    }
  }

  function handleRemove(productId: string) {
    toggleCompare(productId);
    setProducts((prev) => prev.filter((item) => item.id !== productId));
  }

  if (loading) return <LoadingView label="Loading product comparison..." />;
  if (error) return <ErrorView message={error} />;
  if (!products.length) return <EmptyView title="Select 2–4 products to compare" />;

  const specKeys = Array.from(
    new Set(products.flatMap((p) => Object.keys(p.specs || {})))
  ).slice(0, 8);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {products.map((p) => {
            const pctOff = computePercentOff(p.priceCents, p.compareAtPriceCents);
            const quickStatus = canQuickAddProduct(p);
            const isOut = quickStatus.reason === 'out_of_stock' || quickStatus.reason === 'unavailable';
            return (
              <View key={p.id} style={styles.col}>
                <Image
                  source={{
                    uri:
                      p.images[0] ||
                      'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
                  }}
                  style={styles.img}
                />
                {p.storeSlug ? (
                  <TouchableOpacity
                    onPress={() =>
                      navigation.navigate('Storefront', { slug: p.storeSlug!, storeId: p.storeId })
                    }
                  >
                    <Text style={styles.storeLink} numberOfLines={1}>
                      {p.storeName || p.storeSlug}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <Text style={styles.title} numberOfLines={2}>
                  {p.title}
                </Text>
                <View style={styles.priceWrap}>
                  <Text style={styles.price}>{formatMoney(p.priceCents)}</Text>
                  {p.compareAtPriceCents && p.compareAtPriceCents > p.priceCents ? (
                    <Text style={styles.comparePrice}>{formatMoney(p.compareAtPriceCents)}</Text>
                  ) : null}
                  {pctOff ? <Badge label={`-${pctOff}%`} tone="success" /> : null}
                </View>
                <View style={styles.row}>
                  <Text style={styles.lbl}>Rating</Text>
                  <Text style={styles.val}>
                    {p.ratingAvg.toFixed(1)} / 5 ({p.ratingCount})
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
                  <Text style={[styles.val, isOut ? { color: COLORS.danger } : null]}>
                    {p.trackInventory ? (p.stockQty > 0 ? p.stockQty : 'Out of stock') : 'In stock'}
                  </Text>
                </View>
                {specKeys.map((k) => (
                  <View key={k} style={styles.row}>
                    <Text style={styles.lbl}>{k}</Text>
                    <Text style={styles.val}>{p.specs?.[k] || '—'}</Text>
                  </View>
                ))}
                <TouchableOpacity
                  style={[styles.cartBtn, isOut ? styles.cartBtnDisabled : null]}
                  disabled={isOut || addingId === p.id}
                  onPress={() => void handleAddToCart(p)}
                >
                  {addingId === p.id ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.cartBtnText}>
                      {isOut
                        ? 'Out of Stock'
                        : quickStatus.reason === 'choose_options'
                          ? 'Choose Options'
                          : 'Add to Cart'}
                    </Text>
                  )}
                </TouchableOpacity>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.viewBtn, { flex: 1 }]}
                    onPress={() => navigation.navigate('ProductDetail', { idOrSlug: p.slug || p.id, storeSlug: p.storeSlug })}
                  >
                    <Text style={styles.viewBtnText}>Details</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleRemove(p.id)}
                  >
                    <Text style={styles.removeBtnText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  col: {
    width: 224,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  img: { width: '100%', height: 140, borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt },
  storeLink: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.ink, minHeight: 40 },
  priceWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  price: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  comparePrice: { fontSize: 12, color: COLORS.inkMuted, textDecorationLine: 'line-through' },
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
  cartBtn: {
    marginTop: 6,
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  cartBtnDisabled: { backgroundColor: COLORS.border },
  cartBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  actionRow: { flexDirection: 'row', gap: 6 },
  viewBtn: {
    backgroundColor: COLORS.ink,
    paddingVertical: 9,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  viewBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { color: COLORS.danger, fontWeight: '700', fontSize: 12 },
});
