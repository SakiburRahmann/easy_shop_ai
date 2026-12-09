import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Calendar, Clock } from 'lucide-react-native';
import type { ProductDTO } from '@easyshop/shared';
import { apiGet } from '../lib/api';
import {
  buildQuickDateChoices,
  QUICK_TIME_CHOICES,
} from '../lib/chat-and-booking-helpers';
import {
  buildCustomServiceSlot,
  formatServiceSlot,
  todayIsoDate,
  type ServiceSlotValue,
} from '../lib/commerce-helpers';
import { useEntrance } from '../lib/motion';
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
  const sheetEntrance = useEntrance({ delayMs: 30 });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [presets, setPresets] = useState<ServiceSlotValue[]>([]);
  const [durationMins, setDurationMins] = useState(60);
  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number | null>(null);
  const [customDate, setCustomDate] = useState(todayIsoDate());
  const [customStart, setCustomStart] = useState('10:00');
  const [errorText, setErrorText] = useState<string | null>(null);

  const quickDates = useMemo(() => buildQuickDateChoices(4), []);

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

  const previewSlot = useMemo(() => {
    if (selectedPresetIdx !== null && presets[selectedPresetIdx]) {
      return {
        ...presets[selectedPresetIdx]!,
        date: presets[selectedPresetIdx]!.date || todayIsoDate(),
        available: true,
      };
    }
    return buildCustomServiceSlot({ date: customDate, startTime: customStart, durationMins });
  }, [selectedPresetIdx, presets, customDate, customStart, durationMins]);

  async function handleConfirm() {
    setErrorText(null);
    const slot = previewSlot;
    if (!slot) {
      setErrorText('Enter a valid date (YYYY-MM-DD) and start time (HH:MM, e.g. 14:30).');
      return;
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
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: sheetEntrance.style.opacity,
              transform: [{ translateY: sheetEntrance.style.translateY }],
            },
          ]}
        >
          <Text style={styles.title}>Book Service Time</Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {productTitle}
          </Text>

          {loading ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 14 }}>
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
                          accessibilityRole="button"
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
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.chipTxt,
                          selectedPresetIdx === null ? { color: '#FFFFFF' } : null,
                        ]}
                      >
                        Custom date &amp; time
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {(presets.length === 0 || selectedPresetIdx === null) && (
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Calendar size={14} color={COLORS.inkSoft} />
                    <Text style={styles.label}>Pick a Date ({durationMins} min session)</Text>
                  </View>
                  <View style={styles.chipsWrap}>
                    {quickDates.map((d) => {
                      const active = customDate.trim() === d.isoDate;
                      return (
                        <TouchableOpacity
                          key={d.isoDate}
                          style={[styles.chip, active ? styles.chipActive : null]}
                          onPress={() => {
                            setErrorText(null);
                            setCustomDate(d.isoDate);
                          }}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.chipTxt, active ? { color: '#FFFFFF' } : null]}>
                            {d.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput
                    style={styles.input}
                    value={customDate}
                    onChangeText={setCustomDate}
                    placeholder="YYYY-MM-DD (e.g. 2026-12-20)"
                    placeholderTextColor={COLORS.inkMuted}
                    autoCapitalize="none"
                    accessibilityLabel="Custom booking date"
                  />

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <Clock size={14} color={COLORS.inkSoft} />
                    <Text style={styles.label}>Pick Start Time</Text>
                  </View>
                  <View style={styles.chipsWrap}>
                    {QUICK_TIME_CHOICES.map((t) => {
                      const active = customStart.trim() === t.value;
                      return (
                        <TouchableOpacity
                          key={t.value}
                          style={[styles.chip, active ? styles.chipActive : null]}
                          onPress={() => {
                            setErrorText(null);
                            setCustomStart(t.value);
                          }}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.chipTxt, active ? { color: '#FFFFFF' } : null]}>
                            {t.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput
                    style={styles.input}
                    value={customStart}
                    onChangeText={setCustomStart}
                    placeholder="Start time HH:MM (e.g. 14:00)"
                    placeholderTextColor={COLORS.inkMuted}
                    autoCapitalize="none"
                    accessibilityLabel="Custom start time"
                  />
                </View>
              )}

              {previewSlot ? (
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryEyebrow}>Selected Appointment</Text>
                  <Text style={styles.summaryText}>{formatServiceSlot(previewSlot)}</Text>
                </View>
              ) : null}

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
        </Animated.View>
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
    color: COLORS.ink,
  },
  summaryCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    padding: 12,
    gap: 2,
  },
  summaryEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: COLORS.primary,
  },
  summaryText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  errorTxt: { fontSize: 12, fontWeight: '600', color: COLORS.danger },
});
