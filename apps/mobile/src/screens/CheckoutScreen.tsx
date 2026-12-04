import React, { useState } from 'react';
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
import type { OrderDTO } from '@easyshop/shared';
import type { CartStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiPost, createIdempotencyKey } from '../lib/api';
import { analyzeCartFulfillment } from '../lib/navigation-helper';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<CartStackParamList, 'Checkout'>;

export function CheckoutScreen({ navigation }: Props) {
  const { profile } = useAuth();
  const { cart, refreshCart } = useCart();
  const fulfillment = analyzeCartFulfillment(cart.items);

  const saved0 = profile?.savedAddresses?.[0];
  const [recipientName, setRecipientName] = useState(
    saved0?.recipientName || profile?.fullName || ''
  );
  const [phone, setPhone] = useState(saved0?.phone || profile?.phone || '');
  const [line1, setLine1] = useState(saved0?.line1 || '');
  const [city, setCity] = useState(saved0?.city || '');
  const [postalCode, setPostalCode] = useState(saved0?.postalCode || '');
  const [country, setCountry] = useState(saved0?.country || 'US');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'simulated_card'>('cod');
  const [notes, setNotes] = useState('');
  const [placing, setPlacing] = useState(false);

  async function placeOrder() {
    if (fulfillment.requiresShippingAddress) {
      if (!recipientName.trim() || !phone.trim() || !line1.trim() || !city.trim() || !postalCode.trim()) {
        Alert.alert('Shipping Address Required', 'Please fill out all shipping fields.');
        return;
      }
    }

    setPlacing(true);
    try {
      const { data } = await apiPost<{ orders: OrderDTO[] }>('/checkout', {
        idempotencyKey: createIdempotencyKey(),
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
        discountCodesByStore: {},
        notes: notes.trim() || undefined,
      });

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
      {fulfillment.requiresShippingAddress ? (
        <View style={styles.card}>
          <Text style={styles.title}>Shipping Address</Text>
          {profile?.savedAddresses?.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
              {profile.savedAddresses.map((addr, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.addrChip}
                  onPress={() => {
                    setRecipientName(addr.recipientName);
                    setPhone(addr.phone);
                    setLine1(addr.line1);
                    setCity(addr.city);
                    setPostalCode(addr.postalCode);
                    setCountry(addr.country);
                  }}
                >
                  <Text style={styles.addrChipTxt}>{addr.label}: {addr.line1}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
          <TextInput style={styles.input} placeholder="Recipient Name *" value={recipientName} onChangeText={setRecipientName} />
          <TextInput style={styles.input} placeholder="Phone *" value={phone} onChangeText={setPhone} />
          <TextInput style={styles.input} placeholder="Street Address *" value={line1} onChangeText={setLine1} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput style={[styles.input, { flex: 1 }]} placeholder="City *" value={city} onChangeText={setCity} />
            <TextInput style={[styles.input, { flex: 1 }]} placeholder="Postal Code *" value={postalCode} onChangeText={setPostalCode} />
          </View>
          <TextInput style={styles.input} placeholder="Country *" value={country} onChangeText={setCountry} />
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
          value={notes}
          onChangeText={setNotes}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Order Summary</Text>
        <View style={styles.row}>
          <Text style={styles.muted}>Subtotal</Text>
          <Text style={styles.val}>{formatMoney(cart.totals.subtotalCents)}</Text>
        </View>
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
          <Text style={styles.title}>{formatMoney(cart.totals.totalCents)}</Text>
        </View>
      </View>

      <PrimaryButton
        label={`Confirm Order · ${formatMoney(cart.totals.totalCents)}`}
        variant="secondary"
        loading={placing}
        onPress={() => void placeOrder()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, gap: 14, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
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
  },
  addrChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primarySoft,
    marginRight: 8,
  },
  addrChipTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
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
