import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { type SellerAIPlannedMutation } from '@easyshop/shared';
import { COLORS, RADII } from '../lib/theme';

/**
 * Seller AI mutation confirmation sheet (audit D7, P2 AI-safety UX).
 *
 * The mobile Seller Assistant used to post `applyMutations: true` directly —
 * a single prompt could silently edit the storefront draft, create promo
 * codes, and add products. The charter requires state-changing AI tools to
 * get explicit user confirmation; the web panel reviews via the draft-AST
 * editor, but promo/product rows were still written instantly.
 *
 * Flow: the screen runs a dry-run (`applyMutations: false`), then shows the
 * returned `plannedMutations` here. NOTHING reaches the API twice or applies
 * until the seller taps Apply. Cancel discards — no hidden state.
 */
export function SellerAIConfirmSheet({
  visible,
  planned,
  applying,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  planned: SellerAIPlannedMutation[];
  applying: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} animationType='slide' transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Review AI changes</Text>
          <Text style={styles.subtitle}>
            Nothing is applied yet. The assistant proposes {planned.length} change
            {planned.length === 1 ? '' : 's'} — confirm each batch before it touches your store.
          </Text>

          <ScrollView style={styles.list} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
            {planned.map((m, i) => (
              <View key={`${m.kind}-${i}`} style={styles.planRow}>
                <View style={styles.planBadge}>
                  <Text style={styles.planBadgeText}>{PLANNED_KIND_LABEL[m.kind] ?? m.kind}</Text>
                </View>
                <Text style={styles.planSummary}>{m.summary}</Text>
              </View>
            ))}
          </ScrollView>

          <Text style={styles.note}>
            Website edits land in your site draft; promo codes and products are created immediately on apply.
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.button, styles.cancelButton]}
              onPress={onCancel}
              disabled={applying}
              accessibilityRole='button'
              accessibilityLabel='Cancel AI changes'
            >
              <Text style={styles.cancelLabel}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.applyButton, applying && styles.buttonDisabled]}
              onPress={onConfirm}
              disabled={applying}
              accessibilityRole='button'
              accessibilityLabel='Apply AI changes'
            >
              <Text style={styles.applyLabel}>{applying ? 'Applying…' : `Apply ${planned.length} change${planned.length === 1 ? '' : 's'}`}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const PLANNED_KIND_LABEL: Record<SellerAIPlannedMutation['kind'], string> = {
  ast_update: 'SITE',
  discount_create: 'PROMO',
  product_create: 'PRODUCT',
  product_update: 'PRODUCT',
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 19, 21, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    padding: 20,
    paddingTop: 24,
    maxHeight: '80%',
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.inkSoft,
    lineHeight: 18,
  },
  list: {
    flexGrow: 0,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 10,
  },
  planBadge: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  planBadgeText: {
    color: COLORS.surface,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  planSummary: {
    flex: 1,
    fontSize: 13,
    color: COLORS.ink,
    lineHeight: 18,
  },
  note: {
    fontSize: 11,
    color: COLORS.inkMuted,
    lineHeight: 15,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    borderRadius: RADII.md,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cancelLabel: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  applyButton: {
    backgroundColor: COLORS.primary,
  },
  applyLabel: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
