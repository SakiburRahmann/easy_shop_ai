import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, RADII } from '../lib/theme';
import { formatNotificationAge, sellerNotificationTone } from '../lib/seller-notifications';
import { type NotificationItem } from '../context/CartContext';

/**
 * Seller notifications center — full-list sheet (audit item 1, extracted in D8).
 *
 * D8 survey (2026-12-22) found this modal duplicated verbatim (2 x 66 lines,
 * both `visible={notifOpen}`) inside SellerDashboardScreen — the #345 rebase
 * kept both conflict sides. Extraction makes the single render structural, so
 * the duplication cannot come back through a future merge.
 */
export function SellerNotificationsSheet({
  visible,
  alerts,
  onClose,
  onMarkRead,
}: {
  visible: boolean;
  alerts: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide">
      <View style={styles.screen}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 52 }}>
          <Text style={styles.title}>Notifications</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 8 }}>
          {alerts.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.title}>All caught up</Text>
              <Text style={styles.muted}>
                No seller alerts. When a customer requests a human, the Store AI escalates, or a new
                customer message arrives while you are in human mode, it shows up here.
              </Text>
            </View>
          ) : (
            alerts.map((n: NotificationItem) => {
              const tone = sellerNotificationTone(n.type);
              const toneBg =
                tone === 'danger'
                  ? COLORS.dangerSoft
                  : tone === 'warning'
                    ? COLORS.warningSoft
                    : tone === 'primary'
                      ? COLORS.primarySoft
                      : COLORS.surface;
              return (
                <TouchableOpacity
                  key={n.id}
                  style={[
                    styles.card,
                    !n.isRead ? { backgroundColor: toneBg, borderColor: COLORS.border } : null,
                  ]}
                  onPress={() => {
                    if (!n.isRead) onMarkRead(n.id);
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontWeight: n.isRead ? '600' : '800', flex: 1 }}>{n.title}</Text>
                    <Text style={styles.muted}>{formatNotificationAge(n.createdAt)}</Text>
                  </View>
                  {n.body ? (
                    <Text style={styles.muted} numberOfLines={2}>
                      {n.body}
                    </Text>
                  ) : null}
                  {!n.isRead ? (
                    <Text style={{ color: COLORS.primary, fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                      Tap to mark read
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })
          )}
          {alerts.length > 0 ? (
            <Text style={styles.muted}>
              Personal shopper mail (order updates for your own purchases) stays in Account → Notifications.
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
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
});
