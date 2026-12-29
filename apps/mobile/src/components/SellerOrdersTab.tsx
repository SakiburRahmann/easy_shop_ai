import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { type OrderDTO } from '@easyshop/shared';
import {
  getSellerNextOrderStatuses,
  type GroupedAbandonedCart,
} from '../lib/commerce-helpers';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge } from '../components/UIKit';

/** Fields the returns & refunds card renders (GET /seller/stores/:id/returns rows). */
export interface SellerReturnRow {
  id: string;
  order_id: string;
  status: string;
  reason: string;
  refund_cents?: number | null;
  orders?: { order_number?: string; total_cents?: number } | null;
}

/** Fields the B2B quote card renders (GET /seller/stores/:id/quotes rows). */
export interface SellerQuoteRow {
  id: string;
  status: string;
  customer_name: string;
  customer_email: string;
  quantity: number;
  target_price_cents?: number | null;
  quoted_unit_cents?: number | null;
  notes?: string | null;
  seller_response?: string | null;
  products?: { title?: string; slug?: string } | null;
}

/**
 * Orders tab — store orders, returns & refunds, B2B quotes, abandoned carts.
 *
 * Extracted verbatim from SellerDashboardScreen so the 2k-line screen shrinks
 * by structure, not by behavior: every list, per-row text field and status
 * map stays owned by the screen and arrives as explicit props. The next-status
 * chips are derived here from the same pure helper (getSellerNextOrderStatuses)
 * the inline version used, so the ladder semantics are untouched.
 */
export function SellerOrdersTab({
  orders,
  trackingByOrder,
  onTrackingChange,
  onUpdateOrderStatus,
  returnsList,
  onResolveReturn,
  quotesList,
  quotePriceById,
  onQuotePriceChange,
  quoteNoteById,
  onQuoteNoteChange,
  onRespondQuote,
  abandoned,
  nudgeCodeByCart,
  onNudgeCodeChange,
  onNudgeCart,
}: {
  orders: OrderDTO[];
  trackingByOrder: Record<string, string>;
  onTrackingChange: (orderId: string, text: string) => void;
  onUpdateOrderStatus: (
    orderId: string,
    status: 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled',
  ) => void;
  returnsList: SellerReturnRow[];
  onResolveReturn: (returnId: string, status: 'approved' | 'rejected' | 'refunded') => void;
  quotesList: SellerQuoteRow[];
  quotePriceById: Record<string, string>;
  onQuotePriceChange: (quoteId: string, text: string) => void;
  quoteNoteById: Record<string, string>;
  onQuoteNoteChange: (quoteId: string, text: string) => void;
  onRespondQuote: (quote: SellerQuoteRow, status: 'quoted' | 'declined') => void;
  abandoned: GroupedAbandonedCart[];
  nudgeCodeByCart: Record<string, string>;
  onNudgeCodeChange: (cartId: string, text: string) => void;
  onNudgeCart: (cartId: string) => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      {orders.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.muted}>No store orders yet.</Text>
        </View>
      )}
      {orders.map((o) => {
        const nextActions = getSellerNextOrderStatuses(o.status);
        const canShip = nextActions.some((a) => a.status === 'shipped');
        return (
          <View key={o.id} style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '700' }}>#{o.orderNumber}</Text>
              <Badge label={o.status} tone="primary" />
            </View>
            <Text style={styles.muted}>
              {formatMoney(o.totalCents)} · {o.paymentMethod} ({o.paymentStatus})
            </Text>
            {o.trackingNumber ? (
              <Text style={styles.muted}>Tracking: {o.trackingNumber}</Text>
            ) : null}
            {canShip && (
              <TextInput
                style={styles.input}
                placeholder="Optional tracking number before shipping"
                placeholderTextColor={COLORS.inkMuted}
                value={trackingByOrder[o.id] || ''}
                onChangeText={(txt) => onTrackingChange(o.id, txt)}
              />
            )}
            {nextActions.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {nextActions.map((act) => (
                  <TouchableOpacity
                    key={act.status}
                    style={[
                      styles.actionChip,
                      act.status === 'cancelled' ? styles.dangerChip : null,
                    ]}
                    onPress={() => onUpdateOrderStatus(o.id, act.status)}
                  >
                    <Text
                      style={[
                        styles.actionChipTxt,
                        act.status === 'cancelled' ? { color: COLORS.danger } : null,
                      ]}
                    >
                      {act.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {returnsList.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>Returns &amp; Refunds ({returnsList.length})</Text>
          {returnsList.map((ret) => (
            <View key={ret.id} style={styles.nestedRow}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700' }}>
                  #{ret.orders?.order_number || ret.order_id.slice(0, 8)}
                </Text>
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
              </View>
              <Text style={styles.muted}>{ret.reason}</Text>
              {(ret.status === 'requested' || ret.status === 'approved') && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ret.status === 'requested' && (
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => onResolveReturn(ret.id, 'approved')}
                    >
                      <Text style={styles.actionChipTxt}>Approve</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.actionChip}
                    onPress={() => onResolveReturn(ret.id, 'refunded')}
                  >
                    <Text style={styles.actionChipTxt}>Refund &amp; Restock</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionChip, styles.dangerChip]}
                    onPress={() => onResolveReturn(ret.id, 'rejected')}
                  >
                    <Text style={[styles.actionChipTxt, { color: COLORS.danger }]}>Reject</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {quotesList.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>B2B Quote Requests ({quotesList.length})</Text>
          {quotesList.map((q) => (
            <View key={q.id} style={styles.nestedRow}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700' }}>
                  {q.products?.title || 'Wholesale Inquiry'} ({q.quantity}x)
                </Text>
                <Badge label={q.status} tone="primary" />
              </View>
              <Text style={styles.muted}>
                {q.customer_name} ({q.customer_email})
                {typeof q.target_price_cents === 'number'
                  ? ` · Target ${formatMoney(q.target_price_cents)}/unit`
                  : ''}
              </Text>
              {q.notes ? <Text style={styles.muted}>{q.notes}</Text> : null}
              {q.status === 'open' || q.status === 'pending' ? (
                <View style={{ gap: 6 }}>
                  <TextInput
                    style={styles.input}
                    placeholder="Quoted unit price (USD)"
                    placeholderTextColor={COLORS.inkMuted}
                    keyboardType="decimal-pad"
                    value={quotePriceById[q.id] || ''}
                    onChangeText={(txt) => onQuotePriceChange(q.id, txt)}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Seller response note"
                    placeholderTextColor={COLORS.inkMuted}
                    value={quoteNoteById[q.id] || ''}
                    onChangeText={(txt) => onQuoteNoteChange(q.id, txt)}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => onRespondQuote(q, 'quoted')}
                    >
                      <Text style={styles.actionChipTxt}>Send Quote</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() => onRespondQuote(q, 'declined')}
                    >
                      <Text style={[styles.actionChipTxt, { color: COLORS.danger }]}>
                        Decline
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}

      {abandoned.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>Abandoned Carts ({abandoned.length})</Text>
          {abandoned.map((ac) => (
            <View key={ac.cartId} style={styles.nestedRow}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700' }}>{ac.customerName}</Text>
                <Text style={styles.muted}>
                  {ac.itemCount} items · {formatMoney(ac.totalCents)}
                </Text>
              </View>
              <Text style={styles.muted} numberOfLines={2}>
                {ac.items.map((it) => `${it.title} ×${it.quantity}`).join(', ')}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Optional promo code (e.g. SAVE10)"
                  placeholderTextColor={COLORS.inkMuted}
                  autoCapitalize="characters"
                  value={nudgeCodeByCart[ac.cartId] ?? ac.nudgeDiscountCode ?? ''}
                  onChangeText={(txt) => onNudgeCodeChange(ac.cartId, txt)}
                />
                <TouchableOpacity
                  style={styles.actionChip}
                  onPress={() => onNudgeCart(ac.cartId)}
                >
                  <Text style={styles.actionChipTxt}>Send Nudge</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  nestedRow: {
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 10,
    gap: 6,
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkSoft },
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
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primarySoft,
  },
  dangerChip: {
    backgroundColor: COLORS.dangerSoft,
  },
  actionChipTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
});
