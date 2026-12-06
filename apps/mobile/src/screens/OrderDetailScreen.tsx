import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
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
import { apiGet, apiPost } from '../lib/api';
import { formatServiceSlot, isOrderCancellable } from '../lib/commerce-helpers';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, ErrorView, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<CartStackParamList, 'OrderDetail'>;

interface ReturnRow {
  id: string;
  status: string;
  reason: string;
  refund_cents?: number | null;
  seller_note?: string | null;
  created_at?: string;
}

export function OrderDetailScreen({ route }: Props) {
  const { orderId } = route.params;
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [returns, setReturns] = useState<ReturnRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<{ order: OrderDTO; returns?: ReturnRow[] }>(`/orders/${orderId}`);
      setOrder(data.order);
      setReturns(data.returns ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load order');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !order) return <LoadingView label="Loading order..." />;
  if (error || !order) return <ErrorView message={error || 'Order not found'} onRetry={() => void load()} />;

  async function cancelOrder() {
    try {
      await apiPost(`/orders/${orderId}/cancel`);
      await load();
      Alert.alert('Order Cancelled', 'Your order was cancelled and inventory has been released.');
    } catch (err) {
      Alert.alert('Cannot cancel', err instanceof Error ? err.message : 'Failed');
    }
  }

  async function submitReturn() {
    if (returnReason.trim().length < 5) {
      Alert.alert('Provide reason', 'Describe why you are requesting a return (min 5 chars).');
      return;
    }
    try {
      await apiPost(`/orders/${orderId}/returns`, { reason: returnReason.trim() });
      setReturnReason('');
      await load();
      Alert.alert('Return Requested', 'The seller has been notified.');
    } catch (err) {
      Alert.alert('Return error', err instanceof Error ? err.message : 'Failed');
    }
  }

  const addr = order.shippingAddress as Record<string, unknown> | null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.title}>Order #{order.orderNumber}</Text>
          <Badge label={order.status} tone="primary" />
        </View>
        <Text style={styles.muted}>Payment: {order.paymentMethod} ({order.paymentStatus})</Text>
        {order.trackingNumber ? (
          <Text style={styles.muted}>Tracking: {order.trackingNumber}</Text>
        ) : null}
        {order.notes ? <Text style={styles.muted}>Note: {order.notes}</Text> : null}
      </View>

      {addr ? (
        <View style={styles.card}>
          <Text style={styles.title}>Shipping Address</Text>
          <Text style={styles.muted}>
            {[addr.recipientName, addr.line1, addr.city, addr.postalCode, addr.country]
              .filter((x) => typeof x === 'string' && x.trim())
              .join(', ')}
          </Text>
          {typeof addr.phone === 'string' && addr.phone ? (
            <Text style={styles.muted}>Phone: {addr.phone}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.title}>Items</Text>
        {order.items.map((it) => {
          const slotLabel = formatServiceSlot(it.serviceSlot);
          return (
            <View key={it.id} style={styles.itemRow}>
              <Text style={styles.itemTitle}>
                {it.title} × {it.quantity}
              </Text>
              {it.variantTitle ? <Text style={styles.muted}>Option: {it.variantTitle}</Text> : null}
              <Text style={styles.muted}>
                {it.fulfillmentType} · {formatMoney(it.lineTotalCents)}
              </Text>
              {slotLabel ? <Text style={styles.slotText}>Booked: {slotLabel}</Text> : null}
              {it.digitalDownloadUrl ? (
                <TouchableOpacity
                  style={styles.dlBtn}
                  onPress={() => void Linking.openURL(it.digitalDownloadUrl!)}
                >
                  <Text style={styles.dlText}>Download Digital File</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Totals</Text>
        <View style={styles.row}>
          <Text style={styles.muted}>Subtotal</Text>
          <Text style={styles.muted}>{formatMoney(order.subtotalCents)}</Text>
        </View>
        {order.discountCents > 0 && (
          <View style={styles.row}>
            <Text style={[styles.muted, { color: COLORS.success }]}>
              Discount{order.discountCode ? ` (${order.discountCode})` : ''}
            </Text>
            <Text style={[styles.muted, { color: COLORS.success }]}>
              −{formatMoney(order.discountCents)}
            </Text>
          </View>
        )}
        <View style={styles.row}>
          <Text style={styles.muted}>Shipping</Text>
          <Text style={styles.muted}>{formatMoney(order.shippingCents)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.muted}>Tax</Text>
          <Text style={styles.muted}>{formatMoney(order.taxCents)}</Text>
        </View>
        <View style={[styles.row, { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 8 }]}>
          <Text style={styles.title}>Total</Text>
          <Text style={styles.title}>{formatMoney(order.totalCents)}</Text>
        </View>
      </View>

      {returns.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>Return &amp; Refund Requests ({returns.length})</Text>
          {returns.map((ret) => (
            <View key={ret.id} style={styles.itemRow}>
              <View style={styles.row}>
                <Badge
                  label={ret.status}
                  tone={
                    ret.status === 'refunded' || ret.status === 'approved'
                      ? 'success'
                      : ret.status === 'rejected'
                        ? 'danger'
                        : 'primary'
                  }
                />
                {typeof ret.refund_cents === 'number' && (
                  <Text style={styles.muted}>{formatMoney(ret.refund_cents)}</Text>
                )}
              </View>
              <Text style={styles.muted}>Reason: {ret.reason}</Text>
              {ret.seller_note ? (
                <Text style={styles.muted}>Seller note: {ret.seller_note}</Text>
              ) : null}
            </View>
          ))}
        </View>
      )}

      {isOrderCancellable(order.status) && (
        <PrimaryButton label="Cancel Order" variant="outline" onPress={() => void cancelOrder()} />
      )}

      {order.status === 'delivered' && (
        <View style={styles.card}>
          <Text style={styles.title}>Request Return / Refund</Text>
          <TextInput
            style={styles.input}
            placeholder="Reason for return..."
            value={returnReason}
            onChangeText={setReturnReason}
          />
          <PrimaryButton label="Submit Return Request" onPress={() => void submitReturn()} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, gap: 14, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkMuted },
  slotText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  itemRow: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 8, gap: 4 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  dlBtn: {
    marginTop: 4,
    backgroundColor: COLORS.successSoft,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    alignSelf: 'flex-start',
  },
  dlText: { color: COLORS.success, fontWeight: '700', fontSize: 12 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
});
