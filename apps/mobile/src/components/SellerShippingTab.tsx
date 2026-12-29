import React from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  buildCheckoutPreviewSentence,
  DEFAULT_SHIPPING_PROFILE,
  formatTaxBpsPercent,
  type ShippingProfileDTO,
} from '../lib/seller-shipping';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { PrimaryButton } from './UIKit';

/**
 * Shipping tab — Markets, Shipping & Tax profile editor.
 *
 * Extracted verbatim from SellerDashboardScreen (web MarketsShippingModule
 * parity) so the 1.8k-line screen shrinks by structure, not by behavior:
 * the shipping form state, save handler and clamping stay owned by the
 * screen and arrive here as explicit props. The checkout calculation
 * preview is derived here from the same pure helper
 * (buildCheckoutPreviewSentence) the inline IIFE used, so the displayed
 * sentence and its money formatting are untouched.
 */
export function SellerShippingTab({
  form,
  currency,
  error,
  saved,
  saving,
  onChangeProfile,
  onSave,
}: {
  /** The screen's shippingForm state (null before first load) — the fallback profile is applied here, exactly where the inline IIFE applied it. */
  form: ShippingProfileDTO | null;
  /** The active store's currency; money previews fall back to USD inside formatMoney when absent. */
  currency?: string;
  /** Save failure surfaced as an alert-styled box (accessibilityRole="alert"). */
  error: string | null;
  /** Transient "Saved" flag flipped by the screen after a successful PUT. */
  saved: boolean;
  /** While the save request is in flight (button spinner). */
  saving: boolean;
  /** Every keystroke replaces the screen's shippingForm with the next profile object. */
  onChangeProfile: (next: ShippingProfileDTO) => void;
  /** Screen-owned save handler (clamped PUT to /seller/stores/:id/shipping). */
  onSave: () => void;
}) {
  const profile = form ?? DEFAULT_SHIPPING_PROFILE;
  const preview = buildCheckoutPreviewSentence(profile, (cents) => formatMoney(cents, currency));
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.title}>Markets, Shipping &amp; Tax</Text>
        <Text style={styles.muted}>
          Authoritative shipping thresholds and tax basis points calculated during multi-store checkout.
        </Text>
      </View>

      {error ? (
        <View style={styles.shipErrorBox}>
          <Text style={styles.shipErrorTxt} accessibilityRole="alert">
            {error}
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.shipFieldLabel}>Profile Name</Text>
        <TextInput
          style={styles.input}
          value={profile.name}
          onChangeText={(v) => onChangeProfile({ ...profile, name: v })}
          placeholder="Standard Shipping"
          placeholderTextColor={COLORS.inkMuted}
        />
        <Text style={styles.shipFieldLabel}>Target Region</Text>
        <TextInput
          style={styles.input}
          value={profile.region}
          onChangeText={(v) => onChangeProfile({ ...profile, region: v })}
          placeholder="GLOBAL"
          placeholderTextColor={COLORS.inkMuted}
          autoCapitalize="characters"
        />
        <Text style={styles.shipFieldLabel}>Flat Shipping Rate (cents)</Text>
        <Text style={styles.shipMoneyPreview}>= {formatMoney(profile.flatRateCents, currency)}</Text>
        <TextInput
          style={styles.input}
          value={String(profile.flatRateCents)}
          keyboardType="numeric"
          placeholderTextColor={COLORS.inkMuted}
          onChangeText={(v) => onChangeProfile({ ...profile, flatRateCents: Math.max(0, parseInt(v, 10) || 0) })}
        />
        <Text style={styles.shipFieldLabel}>Free Shipping Threshold (cents)</Text>
        <Text style={styles.shipMoneyPreview}>
          {profile.freeShippingThresholdCents
            ? `= ${formatMoney(profile.freeShippingThresholdCents, currency)}`
            : 'Disabled'}
        </Text>
        <TextInput
          style={styles.input}
          value={String(profile.freeShippingThresholdCents ?? 0)}
          keyboardType="numeric"
          placeholderTextColor={COLORS.inkMuted}
          onChangeText={(v) => {
            const val = Math.max(0, parseInt(v, 10) || 0);
            onChangeProfile({ ...profile, freeShippingThresholdCents: val > 0 ? val : null });
          }}
        />
        <Text style={styles.shipFieldLabel}>Estimated Delivery Window</Text>
        <TextInput
          style={styles.input}
          value={profile.estimatedDays}
          onChangeText={(v) => onChangeProfile({ ...profile, estimatedDays: v })}
          placeholder="3-5 business days"
          placeholderTextColor={COLORS.inkMuted}
        />
        <Text style={styles.shipFieldLabel}>Tax Rate (bps, 100 = 1%)</Text>
        <Text style={styles.shipMoneyPreview}>= {formatTaxBpsPercent(profile.taxRateBps)}</Text>
        <TextInput
          style={styles.input}
          value={String(profile.taxRateBps)}
          keyboardType="numeric"
          placeholderTextColor={COLORS.inkMuted}
          onChangeText={(v) =>
            onChangeProfile({
              ...profile,
              taxRateBps: Math.max(0, Math.min(5000, parseInt(v, 10) || 0)),
            })
          }
        />
        <View style={styles.shipPickupRow}>
          <Text style={styles.shipFieldLabel}>Enable Local Pickup Option at Checkout</Text>
          <Switch
            value={profile.localPickupEnabled}
            onValueChange={(v) => onChangeProfile({ ...profile, localPickupEnabled: v })}
            accessibilityLabel="Enable local pickup at checkout"
          />
        </View>
      </View>

      <View style={styles.shipPreviewBox}>
        <Text style={styles.shipPreviewTitle}>Checkout Calculation Preview</Text>
        <Text style={styles.muted}>{preview}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.shipFooterRow}>
          {saved ? (
            <Text style={styles.shipSavedTxt}>Saved</Text>
          ) : (
            <Text style={styles.shipSavedPlaceholder} />
          )}
          <PrimaryButton label="Save Shipping Settings" loading={saving} onPress={onSave} />
        </View>
      </View>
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
  shipFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
    marginTop: 10,
    marginBottom: 4,
  },
  shipMoneyPreview: {
    fontSize: 11,
    color: COLORS.inkMuted,
    marginBottom: 2,
  },
  shipPickupRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  shipPreviewBox: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 4,
  },
  shipPreviewTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  shipErrorBox: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  shipErrorTxt: {
    fontSize: 12,
    color: COLORS.danger,
  },
  shipFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shipSavedTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.success,
  },
  shipSavedPlaceholder: { width: 8 },
});
