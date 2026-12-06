import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { ProductDTO } from '@easyshop/shared';
import { apiGet } from '../lib/api';
import {
  buildCustomServiceSlot,
  formatServiceSlot,
  todayIsoDate,
  type ServiceSlotValue,
} from '../lib/commerce-helpers';
import { COLORS, RADII } from '../lib/theme';
import { PrimaryButton } from './UIKit';

interface ServiceSlotModalProps {
  visible: boolean;
  productSlug: string;
  productTitle: string;
  currentSlot: Record<string, unknown> | null;
  onClose: () => void;
  onConfirm: (slot: ServiceSlotValue) => Promise<void> | void;
}

export function ServiceSlotModal({
  visible,
  productSlug,
  productTitle,
  currentSlot,
  onClose,
  onConfirm,
}: ServiceSlotModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [presets, setPresets] = useState<ServiceSlotValue[]>([]);
  const [durationMins, setDurationMins] = useState(60);
  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number | null>(null);
  const [customDate, setCustomDate] = useState(todayIsoDate());
  const [customStart, setCustomStart] = useState('10:00');
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErrorText(null);
    setSelectedPresetIdx(null);
    if (currentSlot && typeof currentSlot.date === 'string') setCustomDate(currentSlot.date);
    if (currentSlot && typeof currentSlot.startTime === 'string') setCustomStart(currentSlot.startTime);

    let active = true;
    setLoading(true);
    apiGet<{ product: ProductDTO }>(`/products/${encodeURIComponent(productSlug)}`)
      .then(({ data }) => {
        if (!active) return;
        const slots = (data.product?.serviceSlots ?? []).filter((s) => s.available !== false);
        setPresets(slots);
        if (data.product?.serviceDurationMins) {
          setDurationMins(data.product.serviceDurationMins);
        }
        if (slots.length > 0 && !currentSlot) {
          setSelectedPresetIdx(0);
        }
      })
      .catch(() => {
        if (active) setPresets([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, productSlug, currentSlot]);

  async function handleConfirm() {
    setErrorText(null);
    let slot: ServiceSlotValue | null = null;
    if (selectedPresetIdx !== null && presets[selectedPresetIdx]) {
      slot = {
        ...presets[selectedPresetIdx]!,
        date: presets[selectedPresetIdx]!.date || todayIsoDate(),
        available: true,
      };
    } else {
      slot = buildCustomServiceSlot({ date: customDate, startTime: customStart, durationMins });
      if (!slot) {
        setErrorText('Enter a valid date (YYYY-MM-DD) and start time (HH:MM, e.g. 14:30).');
        return;
      }
    }

    setSaving(true);
    try {
      await onConfirm(slot);
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save booking time');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Book Service Time</Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {productTitle}
          </Text>

          {loading ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 12 }}>
              {presets.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>Available Preset Slots</Text>
                  <View style={styles.chipsWrap}>
                    {presets.map((slot, idx) => {
                      const active = selectedPresetIdx === idx;
                      return (
                        <TouchableOpacity
                          key={idx}
                          style={[styles.chip, active ? styles.chipActive : null]}
                          onPress={() => setSelectedPresetIdx(idx)}
                        >
                          <Text style={[styles.chipTxt, active ? { color: '#FFFFFF' } : null]}>
                            {formatServiceSlot(slot)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      style={[styles.chip, selectedPresetIdx === null ? styles.chipActive : null]}
                      onPress={() => setSelectedPresetIdx(null)}
                    >
                      <Text
                        style={[styles.chipTxt, selectedPresetIdx === null ? { color: '#FFFFFF' } : null]}
                      >
                        Custom date &amp; time
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {(presets.length === 0 || selectedPresetIdx === null) && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>Choose Date &amp; Start Time ({durationMins} min session)</Text>
                  <TextInput
                    style={styles.input}
                    value={customDate}
                    onChangeText={setCustomDate}
                    placeholder="YYYY-MM-DD (e.g. 2026-12-20)"
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    value={customStart}
                    onChangeText={setCustomStart}
                    placeholder="Start time HH:MM (e.g. 14:00)"
                    autoCapitalize="none"
                  />
                </View>
              )}

              {errorText ? <Text style={styles.errorTxt}>{errorText}</Text> : null}
            </ScrollView>
          )}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Cancel" variant="outline" onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="Confirm Time"
                loading={saving}
                onPress={() => void handleConfirm()}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    padding: 18,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  subtitle: { fontSize: 13, color: COLORS.inkMuted },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  chipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipTxt: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  errorTxt: { fontSize: 12, fontWeight: '600', color: COLORS.danger },
});
