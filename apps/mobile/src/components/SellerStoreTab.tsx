import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WEB_APP_URL } from '../lib/api';
import { type MobileStoreTemplate } from '../lib/commerce-helpers';
import { COLORS, RADII } from '../lib/theme';
import { Badge, PrimaryButton } from '../components/UIKit';

/**
 * Store tab — "Online Storefront & Templates" card (D8 slice 2).
 *
 * Extracted verbatim from SellerDashboardScreen so the 2k-line screen shrinks
 * by structure, not by behavior: the template catalog, the selected id and the
 * publish handler all stay owned by the screen and arrive as explicit props.
 * Every style value, label and interaction is byte-for-byte the render that
 * previously lived inline in the `tab === 'store'` branch.
 */
export function SellerStoreTab({
  store,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onPublish,
}: {
  store: { slug: string };
  templates: MobileStoreTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (id: string) => void;
  onPublish: () => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Online Storefront &amp; Templates</Text>
      <Text style={styles.muted}>
        Shareable URL: {WEB_APP_URL}/store/{store.slug}
      </Text>
      <Text style={{ fontWeight: '700', marginTop: 4 }}>Choose Storefront Template</Text>
      <View style={{ gap: 8 }}>
        {templates.map((tpl) => {
          const active = selectedTemplateId === tpl.id;
          return (
            <TouchableOpacity
              key={tpl.id}
              style={[styles.tplCard, active ? styles.tplCardActive : null]}
              onPress={() => onSelectTemplate(tpl.id)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.swatch, { backgroundColor: tpl.primaryColor }]} />
                <View style={[styles.swatch, { backgroundColor: tpl.accentColor }]} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: COLORS.ink }}>{tpl.name}</Text>
                  <Text style={{ fontSize: 11, color: COLORS.inkMuted }}>{tpl.badge}</Text>
                </View>
                {active ? <Badge label="Selected" tone="primary" /> : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <PrimaryButton label="Publish Storefront Template" onPress={onPublish} />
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
  tplCard: {
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  tplCardActive: {
    borderColor: COLORS.ink,
    backgroundColor: COLORS.surface,
  },
  swatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
});
