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
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { OrderDTO } from '@easyshop/shared';
import type { CartStackParamList, RootTabParamList } from '../navigation/types';
import { apiGet, apiPost } from '../lib/api';
import { useCart } from '../context/CartContext';
import {
  buildOrderTimeline,
  formatServiceSlot,
  isOrderCancellable,
  summarizeRebuyOutcome,
  toRebuyServiceSlot,
} from '../lib/commerce-helpers';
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

interface StatusEventRow {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdAt: string;
}

export function OrderDetailScreen({ route, navigation }: Props) {
  const { orderId } = route.params;
  const { addItem } = useCart();
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [returns, setReturns] = useState<ReturnRow[]>([]);
  const [statusHistory, setStatusHistory] = useState<StatusEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [rebuyBusy, setRebuyBusy] = useState(false);

  const [storeRating, setStoreRating] = useState(5);
  const [storeReviewBody, setStoreReviewBody] = useState('');
  const [storeReviewSent, setStoreReviewSent] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<{
        order: OrderDTO;
        returns?: ReturnRow[];
        statusHistory?: StatusEventRow[];
      }>(`/orders/${orderId}`);
      setOrder(data.order);
      setReturns(data.returns ?? []);
      setStatusHistory(data.statusHistory ?? []);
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
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await apiPost(`/orders/${orderId}/cancel`);
      await load();
      Alert.alert('Order Cancelled', 'Your order was cancelled and inventory has been released.');
    } catch (err) {
      Alert.alert('Cannot cancel', err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionBusy(false);
    }
  }

  async function submitReturn() {
    if (actionBusy) return;
    if (returnReason.trim().length < 5) {
      Alert.alert('Provide reason', 'Describe why you are requesting a return (min 5 chars).');
      return;
    }
    setActionBusy(true);
    try {
      await apiPost(`/orders/${orderId}/returns`, { reason: returnReason.trim() });
      setReturnReason('');
      await load();
      Alert.alert('Return Requested', 'The seller has been notified.');
    } catch (err) {
      Alert.alert('Return error', err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionBusy(false);
    }
  }

  /** Amazon order-detail "Buy it again": re-add every item; failures skip that item only. */
  async function buyAgain() {
    if (!order || rebuyBusy) return;
    setRebuyBusy(true);
    let addedCount = 0;
    let skippedCount = 0;
    try {
      for (const item of order.items) {
        try {
          await addItem({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            serviceSlot: toRebuyServiceSlot(item.serviceSlot),
          });
          addedCount += 1;
        } catch {
          skippedCount += 1;
        }
      }
      const outcome = summarizeRebuyOutcome(addedCount, skippedCount);
      Alert.alert(
        outcome.tone === 'success' ? 'Added to cart' : outcome.tone === 'error' ? 'Could not re-add items' : 'Some items skipped',
        outcome.message
      );
    } finally {
      setRebuyBusy(false);
    }
  }

  async function submitStoreReview() {
    if (!order || actionBusy) return;
    if (storeReviewBody.trim().length < 2) {
      Alert.alert('Add feedback', 'Please write a short review (at least 2 characters).');
      return;
    }
    setActionBusy(true);
    try {
      await apiPost(`/stores/${order.storeId}/reviews`, {
        rating: storeRating,
        title: `Store Review (${storeRating}/5)`,
        body: storeReviewBody.trim(),
      });
      setStoreReviewBody('');
      setStoreReviewSent(true);
      Alert.alert('Thank you', 'Your store review has been published.');
    } catch (err) {
      Alert.alert('Review failed', err instanceof Error ? err.message : 'Unable to submit store review');
    } finally {
      setActionBusy(false);
    }
  }

  const addr = order.shippingAddress as Record<string, unknown> | null;
  const timeline = buildOrderTimeline(statusHistory, order.status);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.title}>Order #{order.orderNumber}</Text>
          <Badge label={order.status} tone="primary" />
        </View>
        {order.storeName ? <Text style={styles.muted}>Store: {order.storeName}</Text> : null}
        <Text style={styles.muted}>Payment: {order.paymentMethod} ({order.paymentStatus})</Text>
        {order.trackingNumber ? (
          <Text style={styles.muted}>Tracking: {order.trackingNumber}</Text>
        ) : null}
        {order.notes ? <Text style={styles.muted}>Note: {order.notes}</Text> : null}
        {order.storeSlug ? (
          <PrimaryButton
            label={`Visit Store: ${order.storeName || order.storeSlug}`}
            variant="secondary"
            onPress={() => {
              const parent = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
              parent?.navigate('StoresTab', {
                screen: 'Storefront',
                params: { slug: order.storeSlug!, storeId: order.storeId },
              });
            }}
          />
        ) : null}
        {order.items.length > 0 ? (
          <PrimaryButton label="Buy Again" variant="secondary" loading={rebuyBusy} onPress={() => void buyAgain()} />
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Status Timeline</Text>
        {timeline.map((entry, idx) => (
          <View key={entry.id} style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                marginTop: 5,
                backgroundColor:
                  idx === timeline.length - 1 ? COLORS.accent : COLORS.inkMuted,
              }}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{entry.label}</Text>
              {entry.detail ? <Text style={styles.muted}>{entry.detail}</Text> : null}
              {entry.createdAt ? (
                <Text style={[styles.muted, { fontSize: 11 }]}>{entry.createdAt.slice(0, 16).replace('T', ' ')}</Text>
              ) : null}
            </View>
          </View>
        ))}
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
        <PrimaryButton label="Cancel Order" variant="outline" loading={actionBusy} onPress={() => void cancelOrder()} />
      )}

      {order.status === 'delivered' && (
        <View style={styles.card}>
          <Text style={styles.title}>Request Return / Refund</Text>
          <TextInput
            style={styles.input}
            placeholder="Reason for return..."
            placeholderTextColor={COLORS.inkMuted}
            value={returnReason}
            onChangeText={setReturnReason}
          />
          <PrimaryButton label="Submit Return Request" loading={actionBusy} onPress={() => void submitReturn()} />
        </View>
      )}

      {order.status === 'delivered' && !storeReviewSent && (
        <View style={styles.card}>
          <Text style={styles.title}>Rate This Store</Text>
          <Text style={styles.muted}>Share your experience with {order.storeName || 'this seller'}.</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity
                key={star}
                style={[styles.starBtn, storeRating === star ? styles.starBtnActive : null]}
                onPress={() => setStoreRating(star)}
              >
                <Text style={{ color: storeRating === star ? '#FFFFFF' : COLORS.ink, fontWeight: '700', fontSize: 12 }}>
                  {star}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder="How was communication, packaging, or delivery?"
            placeholderTextColor={COLORS.inkMuted}
            value={storeReviewBody}
            onChangeText={setStoreReviewBody}
          />
          <PrimaryButton
            label="Post Store Review"
            variant="outline"
            loading={actionBusy}
            onPress={() => void submitStoreReview()}
          />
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
    color: COLORS.ink,
  },
  starBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  starBtnActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
});
