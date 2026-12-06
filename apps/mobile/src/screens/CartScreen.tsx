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
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CartItemDTO } from '@easyshop/shared';
import { Calendar, ChevronRight, Trash2 } from 'lucide-react-native';
import type { CartStackParamList, RootTabParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  calculateAppliedDiscountTotal,
  formatServiceSlot,
  sanitizeCartQuantity,
} from '../lib/commerce-helpers';
import { analyzeCartFulfillment } from '../lib/navigation-helper';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { EmptyView, LoadingView, PrimaryButton } from '../components/UIKit';
import { ServiceSlotModal } from '../components/ServiceSlotModal';

type Props = NativeStackScreenProps<CartStackParamList, 'Cart'>;

export function CartScreen({ navigation }: Props) {
  const { user } = useAuth();
  const {
    cart,
    loading,
    appliedPromos,
    updateQuantity,
    removeItem,
    replaceItemSlot,
    applyPromoCode,
    removePromoCode,
    refreshCart,
  } = useCart();
  const [promoByStore, setPromoByStore] = useState<Record<string, string>>({});
  const [slotModalItem, setSlotModalItem] = useState<CartItemDTO | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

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

  const fulfillment = analyzeCartFulfillment(cart.items);
  const totalDiscountCents = calculateAppliedDiscountTotal(appliedPromos, cart.stores);
  const netGrandTotalCents = Math.max(0, cart.totals.totalCents - totalDiscountCents);

  function openStorefront(slug: string, storeId: string) {
    const root = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
    root?.navigate('StoresTab', {
      screen: 'Storefront',
      params: { slug, storeId },
    });
  }

  function openProductDetail(idOrSlug: string, storeSlug?: string) {
    const root = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
    root?.navigate('MarketplaceTab', {
      screen: 'ProductDetail',
      params: { idOrSlug, storeSlug },
    });
  }

  async function handleQuantityChange(item: CartItemDTO, nextQty: number) {
    if (busyItemId === item.id) return;
    const safeQty = sanitizeCartQuantity(nextQty);
    setBusyItemId(item.id);
    try {
      await updateQuantity(item.id, safeQty);
    } catch (err) {
      Alert.alert(
        safeQty > item.quantity ? 'Stock limit' : 'Update failed',
        err instanceof Error ? err.message : 'Unable to update quantity'
      );
    } finally {
      setBusyItemId((prev) => (prev === item.id ? null : prev));
    }
  }

  async function handleRemoveItem(item: CartItemDTO) {
    if (busyItemId === item.id) return;
    setBusyItemId(item.id);
    try {
      await removeItem(item.id);
    } catch (err) {
      Alert.alert(
        'Remove failed',
        err instanceof Error ? err.message : 'Unable to remove item from cart'
      );
    } finally {
      setBusyItemId((prev) => (prev === item.id ? null : prev));
    }
  }

  async function validatePromo(storeId: string, subtotalCents: number, currency?: string) {
    const code = (promoByStore[storeId] || '').trim().toUpperCase();
    if (!code) return;
    try {
      const promo = await applyPromoCode(storeId, code, subtotalCents);
      setPromoByStore((prev) => ({ ...prev, [storeId]: '' }));
      Alert.alert(
        'Promo Applied',
        `Saved ${formatMoney(promo.discountCents, currency)} with ${promo.code}.`
      );
    } catch (err) {
      Alert.alert('Invalid Code', err instanceof Error ? err.message : 'Code unavailable');
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {fulfillment.missingServiceSlotCount > 0 && (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>
              {fulfillment.missingServiceSlotCount} service booking
              {fulfillment.missingServiceSlotCount === 1 ? ' needs' : 's need'} a time slot
            </Text>
            <Text style={styles.warningSub}>
              Pick a date and time on each service item below before placing your order.
            </Text>
          </View>
        )}

        {cart.stores.map((group) => {
          const applied = appliedPromos[group.store.id];
          const storeDiscount = applied ? Math.min(group.subtotalCents, applied.discountCents) : 0;
          const storeEstimatedTotal = Math.max(0, group.totalCents - storeDiscount);

          return (
            <View key={group.store.id} style={styles.storeGroup}>
              <TouchableOpacity
                style={styles.storeHeaderBtn}
                accessibilityRole="button"
                accessibilityLabel={`Visit ${group.store.name} storefront`}
                onPress={() => openStorefront(group.store.slug || group.store.id, group.store.id)}
              >
                <Text style={styles.storeTitle}>{group.store.name}</Text>
                <View style={styles.storeVisitPill}>
                  <Text style={styles.storeVisitTxt}>Visit Store</Text>
                  <ChevronRight size={13} color={COLORS.primary} />
                </View>
              </TouchableOpacity>
              {group.items.map((item) => {
                const slotText = formatServiceSlot(item.serviceSlot);
                const itemBusy = busyItemId === item.id;
                return (
                  <View key={item.id} style={styles.itemRow}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`View ${item.product.title}`}
                      onPress={() =>
                        openProductDetail(item.product.slug || item.productId, group.store.slug)
                      }
                    >
                      <Image
                        source={{
                          uri:
                            item.product.images[0] ||
                            'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=400&q=80',
                        }}
                        style={styles.thumb}
                      />
                    </TouchableOpacity>
                    <View style={{ flex: 1, gap: 4 }}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${item.product.title} details`}
                        onPress={() =>
                          openProductDetail(item.product.slug || item.productId, group.store.slug)
                        }
                      >
                        <Text style={styles.itemTitle} numberOfLines={2}>
                          {item.product.title}
                        </Text>
                      </TouchableOpacity>
                      {item.variant?.title ? (
                        <Text style={styles.itemMeta}>{item.variant.title}</Text>
                      ) : null}
                      {item.fulfillmentType !== 'physical' ? (
                        <Text style={styles.itemTag}>{item.fulfillmentType.toUpperCase()}</Text>
                      ) : null}

                      {item.fulfillmentType === 'service' && (
                        <TouchableOpacity
                          style={styles.slotPill}
                          onPress={() => setSlotModalItem(item)}
                        >
                          <Calendar size={12} color={slotText ? COLORS.primary : COLORS.danger} />
                          <Text
                            style={[
                              styles.slotPillTxt,
                              !slotText ? { color: COLORS.danger } : null,
                            ]}
                          >
                            {slotText ? `${slotText} (Change)` : 'Select booking time *'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      <Text style={styles.itemPrice}>
                        {formatMoney(item.lineTotalCents, group.store.currency)}
                      </Text>
                      <View style={styles.qtyBar}>
                        <TouchableOpacity
                          style={[styles.qtyBtn, itemBusy ? styles.qtyBtnDisabled : null]}
                          disabled={itemBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease quantity of ${item.product.title}`}
                          onPress={() => void handleQuantityChange(item, item.quantity - 1)}
                        >
                          <Text>−</Text>
                        </TouchableOpacity>
                        <Text style={{ fontWeight: '700', minWidth: 20, textAlign: 'center' }}>
                          {item.quantity}
                        </Text>
                        <TouchableOpacity
                          style={[styles.qtyBtn, itemBusy ? styles.qtyBtnDisabled : null]}
                          disabled={itemBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`Increase quantity of ${item.product.title}`}
                          onPress={() => void handleQuantityChange(item, item.quantity + 1)}
                        >
                          <Text>+</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{ marginLeft: 'auto', opacity: itemBusy ? 0.45 : 1 }}
                          disabled={itemBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.product.title} from cart`}
                          onPress={() => void handleRemoveItem(item)}
                        >
                          <Trash2 size={17} color={COLORS.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })}

              {applied ? (
                <View style={styles.appliedPromoBar}>
                  <Text style={styles.appliedPromoText}>
                    Code {applied.code} applied (−{formatMoney(storeDiscount, group.store.currency)})
                  </Text>
                  <TouchableOpacity onPress={() => removePromoCode(group.store.id)}>
                    <Text style={styles.removePromoText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : (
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
                    onPress={() =>
                      void validatePromo(group.store.id, group.subtotalCents, group.store.currency)
                    }
                  >
                    <Text style={styles.applyText}>Apply</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.breakdown}>
                <Text style={styles.bdText}>
                  Subtotal: {formatMoney(group.subtotalCents, group.store.currency)} · Shipping:{' '}
                  {formatMoney(group.shippingCents, group.store.currency)}
                  {storeDiscount > 0
                    ? ` · Discount: −${formatMoney(storeDiscount, group.store.currency)}`
                    : ''}
                  {group.taxCents > 0
                    ? ` · Tax: ${formatMoney(group.taxCents, group.store.currency)}`
                    : ''}
                </Text>
                <Text style={[styles.bdText, { fontWeight: '700', color: COLORS.ink, marginTop: 2 }]}>
                  Store Total: {formatMoney(storeEstimatedTotal, group.store.currency)}
                </Text>
              </View>
            </View>
          );
        })}

        <TouchableOpacity style={styles.ordersLink} onPress={() => navigation.navigate('Orders')}>
          <Text style={styles.ordersLinkText}>View Order History →</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.totalRow}>
          <View>
            <Text style={styles.totalLabel}>Total ({cart.totals.itemCount} items)</Text>
            {totalDiscountCents > 0 && (
              <Text style={styles.savedLabel}>
                Promo savings: −{formatMoney(totalDiscountCents)}
              </Text>
            )}
          </View>
          <Text style={styles.totalVal}>{formatMoney(netGrandTotalCents)}</Text>
        </View>
        {!user ? (
          <PrimaryButton
            label="Sign In to Checkout (Cart Preserved)"
            variant="secondary"
            onPress={() => {
              const root = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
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

      <ServiceSlotModal
        visible={Boolean(slotModalItem)}
        productSlug={slotModalItem?.product.slug || slotModalItem?.productId || ''}
        productTitle={slotModalItem?.product.title || 'Service Booking'}
        currentSlot={slotModalItem?.serviceSlot ?? null}
        onClose={() => setSlotModalItem(null)}
        onConfirm={async (slot) => {
          if (!slotModalItem) return;
          await replaceItemSlot(slotModalItem, slot);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, paddingBottom: 145, gap: 14 },
  warningCard: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: RADII.lg,
    padding: 12,
    gap: 4,
  },
  warningTitle: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  warningSub: { fontSize: 12, color: '#92400E' },
  storeGroup: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
  },
  storeHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  storeTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink, flex: 1 },
  storeVisitPill: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  storeVisitTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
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
  slotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  slotPillTxt: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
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
  qtyBtnDisabled: { opacity: 0.45 },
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
  appliedPromoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.successSoft,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  appliedPromoText: { fontSize: 12, fontWeight: '700', color: COLORS.success },
  removePromoText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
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
  savedLabel: { fontSize: 11, fontWeight: '700', color: COLORS.success },
  totalVal: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
});
