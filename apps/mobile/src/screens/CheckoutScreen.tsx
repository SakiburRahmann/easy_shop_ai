import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CartItemDTO, OrderDTO } from '@easyshop/shared';
import type { CartStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiPost, createIdempotencyKey } from '../lib/api';
import { trackStoreEvent } from '../lib/analytics';
import {
  calculateAppliedDiscountTotal,
  computeCartSignature,
  formatServiceSlot,
  pickDefaultSavedAddress,
  toDiscountCodesPayload,
} from '../lib/commerce-helpers';
import { analyzeCartFulfillment } from '../lib/navigation-helper';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { PrimaryButton } from '../components/UIKit';
import { ServiceSlotModal } from '../components/ServiceSlotModal';

type Props = NativeStackScreenProps<CartStackParamList, 'Checkout'>;

export function CheckoutScreen({ navigation }: Props) {
  const { profile } = useAuth();
  const {
    cart,
    appliedPromos,
    applyPromoCode,
    removePromoCode,
    clearAppliedPromos,
    replaceItemSlot,
    refreshCart,
  } = useCart();
  const fulfillment = analyzeCartFulfillment(cart.items);
  const cartSignature = useMemo(() => computeCartSignature(cart.items), [cart.items]);

  const savedAddresses = useMemo(() => profile?.savedAddresses ?? [], [profile?.savedAddresses]);
  const defaultSaved = useMemo(
    () => pickDefaultSavedAddress(savedAddresses),
    [savedAddresses]
  );

  const [recipientName, setRecipientName] = useState(
    defaultSaved?.recipientName || profile?.fullName || ''
  );
  const [phone, setPhone] = useState(defaultSaved?.phone || profile?.phone || '');
  const [line1, setLine1] = useState(defaultSaved?.line1 || '');
  const [city, setCity] = useState(defaultSaved?.city || '');
  const [postalCode, setPostalCode] = useState(defaultSaved?.postalCode || '');
  const [country, setCountry] = useState(defaultSaved?.country || 'US');
  const [selectedChipIdx, setSelectedChipIdx] = useState<number | null>(() => {
    if (!defaultSaved) return null;
    const idx = savedAddresses.indexOf(defaultSaved);
    return idx >= 0 ? idx : null;
  });
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'simulated_card'>('cod');
  const [notes, setNotes] = useState('');
  const [promoInputs, setPromoInputs] = useState<Record<string, string>>({});
  const [slotModalItem, setSlotModalItem] = useState<CartItemDTO | null>(null);
  const [placing, setPlacing] = useState(false);

  const userEditedAddressRef = useRef(false);
  const profileHydratedRef = useRef(false);
  const idempotencyKeyRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (userEditedAddressRef.current || profileHydratedRef.current || !profile) return;
    profileHydratedRef.current = true;
    if (defaultSaved) {
      setRecipientName(defaultSaved.recipientName || profile.fullName || '');
      setPhone(defaultSaved.phone || profile.phone || '');
      setLine1(defaultSaved.line1 || '');
      setCity(defaultSaved.city || '');
      setPostalCode(defaultSaved.postalCode || '');
      setCountry(defaultSaved.country || 'US');
      const idx = savedAddresses.indexOf(defaultSaved);
      setSelectedChipIdx(idx >= 0 ? idx : null);
    } else {
      if (profile.fullName) setRecipientName((prev) => prev || profile.fullName || '');
      if (profile.phone) setPhone((prev) => prev || profile.phone || '');
    }
  }, [defaultSaved, profile, savedAddresses]);

  useEffect(() => {
    if (idempotencyKeyRef.current && idempotencyKeyRef.current.signature !== cartSignature) {
      idempotencyKeyRef.current = null;
    }
  }, [cartSignature]);

  const missingServiceItems = cart.items.filter(
    (item) => item.fulfillmentType === 'service' && !formatServiceSlot(item.serviceSlot)
  );
  const totalDiscountCents = calculateAppliedDiscountTotal(appliedPromos, cart.stores);
  const netGrandTotalCents = Math.max(0, cart.totals.totalCents - totalDiscountCents);

  async function handleApplyStorePromo(storeId: string, subtotalCents: number, currency?: string) {
    const code = (promoInputs[storeId] || '').trim().toUpperCase();
    if (!code) return;
    try {
      const promo = await applyPromoCode(storeId, code, subtotalCents);
      setPromoInputs((prev) => ({ ...prev, [storeId]: '' }));
      Alert.alert('Promo Applied', `${promo.code} saved ${formatMoney(promo.discountCents, currency)}.`);
    } catch (err) {
      Alert.alert('Invalid Promo Code', err instanceof Error ? err.message : 'Code ineligible');
    }
  }

  async function placeOrder() {
    if (placing) return;

    if (fulfillment.missingServiceSlotCount > 0 || missingServiceItems.length > 0) {
      Alert.alert(
        'Booking Time Required',
        'Please select a date and time for every bookable service item before placing your order.'
      );
      return;
    }

    if (fulfillment.requiresShippingAddress) {
      if (!recipientName.trim() || !phone.trim() || !line1.trim() || !city.trim() || !postalCode.trim()) {
        Alert.alert('Shipping Address Required', 'Please fill out all shipping fields.');
        return;
      }
    }

    if (!idempotencyKeyRef.current || idempotencyKeyRef.current.signature !== cartSignature) {
      idempotencyKeyRef.current = {
        signature: cartSignature,
        key: createIdempotencyKey(),
      };
    }

    setPlacing(true);
    // Funnel parity with web: the seller dashboard's conversion metrics are
    // driven by checkout_start events; mobile used to skip this step entirely.
    const primaryStoreId = cart.stores[0]?.store.id;
    if (primaryStoreId) {
      void trackStoreEvent({
        storeId: primaryStoreId,
        eventType: 'checkout_start',
        path: '/checkout',
        metadata: { itemCount: cart.totals.itemCount, storeGroups: cart.stores.length },
      });
    }
    try {
      const { data } = await apiPost<{ orders: OrderDTO[] }>('/checkout', {
        idempotencyKey: idempotencyKeyRef.current.key,
        paymentMethod,
        shippingAddress: fulfillment.requiresShippingAddress
          ? {
              label: 'Checkout',
              recipientName: recipientName.trim(),
              phone: phone.trim(),
              line1: line1.trim(),
              city: city.trim(),
              postalCode: postalCode.trim(),
              country: country.trim() || 'US',
              isDefault: false,
            }
          : undefined,
        discountCodesByStore: toDiscountCodesPayload(appliedPromos),
        notes: notes.trim() || undefined,
      });

      idempotencyKeyRef.current = null;
      clearAppliedPromos();
      await refreshCart();
      Alert.alert(
        'Order Confirmed',
        `Placed ${data.orders?.length ?? 1} order(s) successfully!`,
        [{ text: 'View Orders', onPress: () => navigation.replace('Orders') }]
      );
    } catch (err) {
      Alert.alert('Checkout failed', err instanceof Error ? err.message : 'Unable to complete order');
    } finally {
      setPlacing(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      {missingServiceItems.length > 0 && (
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>Service Booking Time Needed</Text>
          <Text style={styles.warningSub}>
            Select a date and time for each service below before confirming checkout.
          </Text>
          {missingServiceItems.map((item) => (
            <View key={item.id} style={styles.slotFixRow}>
              <Text style={styles.slotFixTitle} numberOfLines={1}>
                {item.product.title}
              </Text>
              <TouchableOpacity
                style={styles.slotFixBtn}
                onPress={() => setSlotModalItem(item)}
              >
                <Text style={styles.slotFixBtnTxt}>Choose Time</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {fulfillment.requiresShippingAddress ? (
        <View style={styles.card}>
          <Text style={styles.title}>Shipping Address</Text>
          {savedAddresses.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
              {savedAddresses.map((addr, idx) => {
                const isSelected = selectedChipIdx === idx;
                return (
                  <TouchableOpacity
                    key={addr.id ?? idx}
                    style={[styles.addrChip, isSelected ? styles.addrChipActive : null]}
                    onPress={() => {
                      userEditedAddressRef.current = true;
                      setSelectedChipIdx(idx);
                      setRecipientName(addr.recipientName);
                      setPhone(addr.phone);
                      setLine1(addr.line1);
                      setCity(addr.city);
                      setPostalCode(addr.postalCode);
                      setCountry(addr.country || 'US');
                    }}
                  >
                    <Text style={[styles.addrChipTxt, isSelected ? styles.addrChipTxtActive : null]}>
                      {addr.isDefault ? 'Default · ' : ''}
                      {addr.label}: {addr.line1}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
          <TextInput
            style={styles.input}
            placeholder="Recipient Name *"
            placeholderTextColor={COLORS.inkMuted}
            value={recipientName}
            onChangeText={(txt) => {
              userEditedAddressRef.current = true;
              setSelectedChipIdx(null);
              setRecipientName(txt);
            }}
          />
          <TextInput
            style={styles.input}
            placeholder="Phone *"
            placeholderTextColor={COLORS.inkMuted}
            value={phone}
            onChangeText={(txt) => {
              userEditedAddressRef.current = true;
              setSelectedChipIdx(null);
              setPhone(txt);
            }}
          />
          <TextInput
            style={styles.input}
            placeholder="Street Address *"
            placeholderTextColor={COLORS.inkMuted}
            value={line1}
            onChangeText={(txt) => {
              userEditedAddressRef.current = true;
              setSelectedChipIdx(null);
              setLine1(txt);
            }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="City *"
              placeholderTextColor={COLORS.inkMuted}
              value={city}
              onChangeText={(txt) => {
                userEditedAddressRef.current = true;
                setSelectedChipIdx(null);
                setCity(txt);
              }}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Postal Code *"
              placeholderTextColor={COLORS.inkMuted}
              value={postalCode}
              onChangeText={(txt) => {
                userEditedAddressRef.current = true;
                setSelectedChipIdx(null);
                setPostalCode(txt);
              }}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder="Country *"
            placeholderTextColor={COLORS.inkMuted}
            value={country}
            onChangeText={(txt) => {
              userEditedAddressRef.current = true;
              setSelectedChipIdx(null);
              setCountry(txt);
            }}
          />
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.title}>Digital &amp; Service Fulfillment</Text>
          <Text style={styles.muted}>
            No shipping address required. Digital downloads unlock instantly in your Orders tab after checkout.
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Payment Method</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            style={[styles.payOpt, paymentMethod === 'cod' ? styles.payActive : null]}
            onPress={() => setPaymentMethod('cod')}
          >
            <Text style={[styles.payTxt, paymentMethod === 'cod' ? { color: '#FFFFFF' } : null]}>
              Cash on Delivery
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.payOpt, paymentMethod === 'simulated_card' ? styles.payActive : null]}
            onPress={() => setPaymentMethod('simulated_card')}
          >
            <Text
              style={[
                styles.payTxt,
                paymentMethod === 'simulated_card' ? { color: '#FFFFFF' } : null,
              ]}
            >
              Simulated Card
            </Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={styles.input}
          placeholder="Order notes (optional)"
          placeholderTextColor={COLORS.inkMuted}
          value={notes}
          onChangeText={setNotes}
        />
      </View>

      {cart.stores.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>Promo Codes by Store</Text>
          {cart.stores.map((group) => {
            const promo = appliedPromos[group.store.id];
            return (
              <View key={group.store.id} style={{ gap: 6 }}>
                <Text style={styles.storeLabel}>{group.store.name}</Text>
                {promo ? (
                  <View style={styles.appliedPromoBar}>
                    <Text style={styles.appliedPromoText}>
                      {promo.code} (−{formatMoney(Math.min(group.subtotalCents, promo.discountCents), group.store.currency)})
                    </Text>
                    <TouchableOpacity onPress={() => removePromoCode(group.store.id)}>
                      <Text style={styles.removePromoText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Enter promo code"
                      placeholderTextColor={COLORS.inkMuted}
                      autoCapitalize="characters"
                      value={promoInputs[group.store.id] || ''}
                      onChangeText={(txt) =>
                        setPromoInputs((prev) => ({ ...prev, [group.store.id]: txt }))
                      }
                    />
                    <TouchableOpacity
                      style={styles.applyBtn}
                      onPress={() =>
                        void handleApplyStorePromo(
                          group.store.id,
                          group.subtotalCents,
                          group.store.currency
                        )
                      }
                    >
                      <Text style={styles.applyTxt}>Apply</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Order Summary</Text>
        <View style={styles.row}>
          <Text style={styles.muted}>Subtotal</Text>
          <Text style={styles.val}>{formatMoney(cart.totals.subtotalCents)}</Text>
        </View>
        {totalDiscountCents > 0 && (
          <View style={styles.row}>
            <Text style={[styles.muted, { color: COLORS.success }]}>Promo Discount</Text>
            <Text style={[styles.val, { color: COLORS.success }]}>
              −{formatMoney(totalDiscountCents)}
            </Text>
          </View>
        )}
        <View style={styles.row}>
          <Text style={styles.muted}>Shipping</Text>
          <Text style={styles.val}>{formatMoney(cart.totals.shippingCents)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.muted}>Tax</Text>
          <Text style={styles.val}>{formatMoney(cart.totals.taxCents)}</Text>
        </View>
        <View style={[styles.row, { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 8 }]}>
          <Text style={styles.title}>Total</Text>
          <Text style={styles.title}>{formatMoney(netGrandTotalCents)}</Text>
        </View>
      </View>

      <PrimaryButton
        label={`Confirm Order · ${formatMoney(netGrandTotalCents)}`}
        variant="secondary"
        loading={placing}
        onPress={() => void placeOrder()}
      />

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, gap: 14, paddingBottom: 40 },
  warningCard: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: RADII.lg,
    padding: 14,
    gap: 8,
  },
  warningTitle: { fontSize: 15, fontWeight: '800', color: '#92400E' },
  warningSub: { fontSize: 12, color: '#92400E' },
  slotFixRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  slotFixTitle: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.ink },
  slotFixBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  slotFixBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  storeLabel: { fontSize: 13, fontWeight: '700', color: COLORS.inkSoft },
  muted: { fontSize: 13, color: COLORS.inkMuted, lineHeight: 19 },
  val: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  applyBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  applyTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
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
  addrChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'transparent',
    marginRight: 8,
  },
  addrChipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  addrChipTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  addrChipTxtActive: { color: '#FFFFFF' },
  payOpt: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  payActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  payTxt: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
});
