import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { COLORS, RADII } from '../lib/theme';
import { PrimaryButton } from '../components/UIKit';

/**
 * Create-store onboarding modal.
 *
 * Extracted verbatim from SellerDashboardScreen: the full-screen slide modal a
 * seller with zero stores sees first. All text fields and indexes stay owned
 * by the screen and arrive as explicit props; selecting a category resets the
 * subcategory through the screen's handler, exactly as the inline version did.
 */
export function SellerCreateStoreModal({
  visible,
  storeName,
  onStoreNameChange,
  storeSlug,
  onStoreSlugChange,
  categoryIndex,
  onCategorySelect,
  subcategoryIndex,
  onSubcategorySelect,
  onLaunch,
  onCancel,
}: {
  visible: boolean;
  storeName: string;
  onStoreNameChange: (value: string) => void;
  storeSlug: string;
  onStoreSlugChange: (value: string) => void;
  categoryIndex: number;
  onCategorySelect: (index: number) => void;
  subcategoryIndex: number;
  onSubcategorySelect: (index: number) => void;
  onLaunch: () => void;
  onCancel: () => void;
}) {
  const selCat = BUSINESS_TAXONOMY[categoryIndex] ?? BUSINESS_TAXONOMY[0];

  return (
    <Modal visible={visible} animationType="slide">
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingTop: 52, gap: 12 }}>
        <Text style={styles.title}>Create New Store</Text>
        <TextInput
          style={styles.input}
          placeholder="Store Name"
          placeholderTextColor={COLORS.inkMuted}
          value={storeName}
          onChangeText={onStoreNameChange}
        />
        <TextInput
          style={styles.input}
          placeholder="URL Slug (e.g. urban-thread)"
          placeholderTextColor={COLORS.inkMuted}
          autoCapitalize="none"
          value={storeSlug}
          onChangeText={onStoreSlugChange}
        />
        <Text style={{ fontWeight: '700' }}>Category</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {BUSINESS_TAXONOMY.map((c, idx) => (
            <TouchableOpacity
              key={c.id}
              style={[styles.tabPill, categoryIndex === idx ? styles.pillActive : null]}
              onPress={() => onCategorySelect(idx)}
            >
              <Text style={[styles.tabTxt, categoryIndex === idx ? { color: '#FFFFFF' } : null]}>
                {c.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={{ fontWeight: '700' }}>Subcategory</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(selCat?.subcategories ?? []).map((sc, idx) => (
            <TouchableOpacity
              key={sc.id}
              style={[styles.tabPill, subcategoryIndex === idx ? styles.pillActive : null]}
              onPress={() => onSubcategorySelect(idx)}
            >
              <Text style={[styles.tabTxt, subcategoryIndex === idx ? { color: '#FFFFFF' } : null]}>
                {sc.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <PrimaryButton label="Launch Store" variant="secondary" onPress={onLaunch} />
        <PrimaryButton label="Cancel" variant="outline" onPress={onCancel} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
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
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  pillActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  tabTxt: { fontSize: 12, fontWeight: '600', color: COLORS.ink, textTransform: 'capitalize' },
});
