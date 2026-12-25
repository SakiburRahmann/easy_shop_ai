import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderDTO } from '@easyshop/shared';
import {
  buildAnalyticsCards,
  setupChecklistProgress,
  type SellerOverviewKpis,
  type SellerSetupChecklist,
} from '../lib/seller-analytics';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge } from './UIKit';

/**
 * Analytics tab — setup checklist, performance KPIs and recent orders
 * (D8 residual: the last render-time IIFE in SellerDashboardScreen).
 *
 * Extracted verbatim from SellerDashboardScreen so the screen shrinks by
 * structure, not by behavior: `overview` stays the screen's untyped
 * overview payload and the kpis/setupChecklist projections are derived
 * here exactly where the inline IIFE derived them, so displayed numbers
 * and checklist gating are untouched. The screen keeps ownership of the
 * overview/orders fetches and of the overviewKpis projection its header
 * strip reads; both arrive here as explicit props.
 */
export function SellerAnalyticsTab({
  overview,
  orders,
}: {
  /** The screen's seller overview payload (null until first load). */
  overview: Record<string, unknown> | null;
  /** The screen's loaded orders — they power the conversion/fulfilment cards. */
  orders: OrderDTO[];
}) {
  const overviewKpis = overview?.kpis as SellerOverviewKpis | undefined;
  const overviewChecklist = overview?.setupChecklist as SellerSetupChecklist | undefined;
  const checklist = setupChecklistProgress(overviewChecklist);
  const cards = buildAnalyticsCards(overviewKpis, orders);
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.title}>Setup checklist</Text>
        <Text style={styles.muted}>
          {checklist.done}/{checklist.total} complete ({checklist.pct}%)
        </Text>
        <View style={styles.checklistTrack}>
          <View style={[styles.checklistFill, { width: `${checklist.pct}%` }]} />
        </View>
        {[
          { label: 'Add your first product', ok: Boolean(overviewChecklist?.hasProducts) },
          { label: 'Publish your website', ok: Boolean(overviewChecklist?.hasPublishedWebsite) },
          { label: 'Upload branding (logo or cover)', ok: Boolean(overviewChecklist?.hasBranding) },
        ].map((item) => (
          <View key={item.label} style={styles.checklistRow}>
            <Text style={{ color: item.ok ? COLORS.success : COLORS.inkMuted, fontWeight: '700' }}>
              {item.ok ? '✓' : '○'}
            </Text>
            <Text style={[styles.muted, item.ok ? { color: COLORS.ink } : null]}>{item.label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Performance</Text>
        <View style={styles.kpiGrid}>
          {cards.map((card) => (
            <View key={card.label} style={styles.kpiTile}>
              <Text style={styles.kpiValue}>
                {card.kind === 'money'
                  ? formatMoney(card.value)
                  : card.kind === 'pct'
                    ? `${card.value}%`
                    : String(card.value)}
              </Text>
              <Text style={styles.kpiLabel}>{card.label}</Text>
              {card.hint ? <Text style={styles.kpiHint}>{card.hint}</Text> : null}
            </View>
          ))}
        </View>
      </View>

      {Array.isArray(overview?.recentOrders) && overview.recentOrders.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>Recent orders</Text>
          {overview.recentOrders.slice(0, 8).map((o: { id: string; orderNumber?: string; status?: string; totalCents?: number }) => (
            <View key={o.id} style={styles.clRow}>
              <Text style={{ fontWeight: '600', color: COLORS.ink, flex: 1 }} numberOfLines={1}>
                {o.orderNumber || o.id}
              </Text>
              <Badge label={o.status || 'pending'} tone={o.status === 'cancelled' || o.status === 'refunded' ? 'danger' : o.status === 'delivered' || o.status === 'paid' ? 'success' : 'primary'} />
              <Text style={{ fontWeight: '700', color: COLORS.ink }}>
                {formatMoney(Number(o.totalCents ?? 0))}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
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
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkSoft },
  checklistTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceAlt,
    marginVertical: 8,
    overflow: 'hidden',
  },
  checklistFill: { height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
  checklistRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  kpiTile: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: 10,
  },
  kpiValue: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  kpiLabel: { fontSize: 11, color: COLORS.inkMuted, marginTop: 2, fontWeight: '600' },
  kpiHint: { fontSize: 10, color: COLORS.inkMuted, marginTop: 1 },
  clRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
});
