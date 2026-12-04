import React, { useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Trash2 } from 'lucide-react-native';
import type { CartStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiPost } from '../lib/api';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { EmptyView, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<CartStackParamList, 'Cart'>;

export function CartScreen({ navigation }: Props) {
  const { user } = useAuth();
  const { cart, loading, updateQuantity, removeItem, refreshCart } = useCart();
  const [promoByStore, setPromoByStore] = useState<Record<string, string>>({});

  if (loading && !cart.items.length) return <LoadingView label="Loading cart..." />;

  if (!cart.items.length) {
    return (
      <View style={styles.screen}>
        <EmptyView
          title="Your cart is empty"
          subtitle="Browse products or ask Platform AI to find what you need."
          actionLabel="View Past Orders"
          onAction={() => navigation.navigate('Orders')}
        />
      </View>
    );
  }

  async function validatePromo(storeId: string) {
    const code = (promoByStore[storeId] || '').trim().toUpperCase();
    if (!code) return;
    try {
      await apiPost('/discounts/validate', { storeId, code });
      Alert.alert('Promo Valid', `Code ${code} will be applied at checkout.`);
    } catch (err) {
      Alert.alert('Invalid Code', err instanceof Error ? err.message : 'Code unavailable');
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {cart.stores.map((group) => (
          <View key={group.store.id} style={styles.storeGroup}>
            <Text style={styles.storeTitle}>{group.store.name}</Text>
            {group.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Image
                  source={{
                    uri:
                      item.product.images[0] ||
                      'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=400&q=80',
                  }}
                  style={styles.thumb}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.product.title}
                  </Text>
                  {item.variant?.title ? (
                    <Text style={styles.itemMeta}>{item.variant.title}</Text>
                  ) : null}
                  {item.fulfillmentType !== 'physical' ? (
                    <Text style={styles.itemTag}>{item.fulfillmentType.toUpperCase()}</Text>
                  ) : null}
                  <Text style={styles.itemPrice}>
                    {formatMoney(item.lineTotalCents, group.store.currency)}
                  </Text>
                  <View style={styles.qtyBar}>
                    <TouchableOpacity
                      style={styles.qtyBtn}
                      onPress={() => void updateQuantity(item.id, Math.max(0, item.quantity - 1))}
                    >
                      <Text>−</Text>
                    </TouchableOpacity>
                    <Text style={{ fontWeight: '700', minWidth: 20, textAlign: 'center' }}>
                      {item.quantity}
                    </Text>
                    <TouchableOpacity
                      style={styles.qtyBtn}
                      onPress={() => void updateQuantity(item.id, item.quantity + 1)}
                    >
                      <Text>+</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ marginLeft: 'auto' }}
                      onPress={() => void removeItem(item.id)}
                    >
                      <Trash2 size={17} color={COLORS.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}

            <View style={styles.promoRow}>
              <TextInput
                style={styles.promoInput}
                placeholder="Promo code"
                autoCapitalize="characters"
                value={promoByStore[group.store.id] || ''}
                onChangeText={(txt) =>
                  setPromoByStore((prev) => ({ ...prev, [group.store.id]: txt }))
                }
              />
              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => void validatePromo(group.store.id)}
              >
                <Text style={styles.applyText}>Apply</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.breakdown}>
              <Text style={styles.bdText}>
                Subtotal: {formatMoney(group.subtotalCents, group.store.currency)} · Shipping:{' '}
                {formatMoney(group.shippingCents, group.store.currency)}
              </Text>
            </View>
          </View>
        ))}

        <TouchableOpacity style={styles.ordersLink} onPress={() => navigation.navigate('Orders')}>
          <Text style={styles.ordersLinkText}>View Order History →</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total ({cart.totals.itemCount} items)</Text>
          <Text style={styles.totalVal}>{formatMoney(cart.totals.totalCents)}</Text>
        </View>
        {!user ? (
          <PrimaryButton
            label="Sign In to Checkout (Cart Preserved)"
            variant="secondary"
            onPress={() => {
              const root = navigation.getParent();
              root?.navigate('AccountTab');
            }}
          />
        ) : (
          <PrimaryButton
            label="Proceed to Checkout"
            onPress={() => {
              void refreshCart();
              navigation.navigate('Checkout');
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, paddingBottom: 130, gap: 14 },
  storeGroup: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
  },
  storeTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  itemRow: {
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 10,
  },
  thumb: { width: 72, height: 72, borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt },
  itemTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  itemMeta: { fontSize: 12, color: COLORS.inkMuted },
  itemTag: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  itemPrice: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  qtyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoRow: { flexDirection: 'row', gap: 8 },
  promoInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  applyBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
  applyText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  breakdown: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 8 },
  bdText: { fontSize: 12, color: COLORS.inkMuted },
  ordersLink: { alignItems: 'center', paddingVertical: 10 },
  ordersLinkText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 14, fontWeight: '600', color: COLORS.inkSoft },
  totalVal: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
});
