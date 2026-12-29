import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { Camera, Image as ImageIcon, Send, Sparkles, X } from 'lucide-react-native';
import type { PlatformAINavigationAction, PlatformAIResponse } from '@easyshop/shared';
import { apiPost } from '../lib/api';
import { mapPlatformActionToMobileTarget } from '../lib/navigation-helper';
import type { RootTabParamList } from '../navigation/types';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imageUri?: string;
  actions?: PlatformAINavigationAction[];
}

const SUGGESTIONS = [
  'Find the highest selling item under $100',
  'Show me all audio & electronics stores',
  'Take me to Atelier Kuro storefront',
];

/** Human labels for the action pills (raw snake_case type as fallback). */
const ACTION_LABELS: Record<string, string> = {
  navigate_to_product: 'View product',
  navigate_to_search: 'Search results',
  navigate_to_stores: 'Browse stores',
  navigate_to_store: 'Visit store',
  open_compare: 'Compare',
  open_cart: 'Open cart',
  add_to_cart: 'Add to cart',
  show_message: 'More info',
};

/** The /ai/platform schema caps image payloads at 6,000,000 base64 chars. */
const MAX_IMAGE_BASE64_CHARS = 5_500_000;

export function PlatformAIScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const { addItem } = useCart();
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am EasyShop Platform AI. Ask me to find products, compare options, browse stores, or upload a photo to search visually—I will take you straight there.',
    },
  ]);
  const [input, setInput] = useState('');
  const [selectedImage, setSelectedImage] = useState<{
    uri: string;
    base64: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  } | null>(null);
  const [sending, setSending] = useState(false);

  async function pickImage(useCamera: boolean) {
    const perm = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo/camera access to search by image.');
      return;
    }
    const res = useCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          base64: true,
          quality: 0.6,
        });

    const asset = !res.canceled ? res.assets[0] : undefined;
    if (asset && typeof asset.base64 === 'string' && asset.base64.length > 0) {
      if (asset.base64.length > MAX_IMAGE_BASE64_CHARS) {
        Alert.alert(
          'Photo too large',
          'Please pick a smaller photo or retake it closer to the item — visual search accepts images up to ~4 MB.'
        );
        return;
      }
      const mime: 'image/jpeg' | 'image/png' =
        asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      setSelectedImage({ uri: asset.uri, base64: asset.base64, mimeType: mime });
    }
  }

  function executeAction(action: PlatformAINavigationAction) {
    const target = mapPlatformActionToMobileTarget(action);
    switch (target.screen) {
      case 'ProductDetail':
        navigation.navigate('MarketplaceTab', {
          screen: 'ProductDetail',
          params: target.params,
        });
        break;
      case 'Search':
        navigation.navigate('MarketplaceTab', {
          screen: 'Search',
          params: target.params,
        });
        break;
      case 'StoresDirectory':
        navigation.navigate('StoresTab', {
          screen: 'StoresDirectory',
          params: target.params,
        });
        break;
      case 'Storefront':
        navigation.navigate('StoresTab', {
          screen: 'Storefront',
          params: target.params,
        });
        break;
      case 'Cart':
        navigation.navigate('CartTab');
        break;
      case 'Compare':
        navigation.navigate('MarketplaceTab', {
          screen: 'Compare',
          params: target.params,
        });
        break;
      case 'ConfirmAddToCart':
        Alert.alert(
          'Add to Cart',
          `Add ${target.params.quantity} item(s) to your cart?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Confirm',
              onPress: () =>
                void addItem({
                  productId: target.params.productId,
                  variantId: target.params.variantId,
                  quantity: target.params.quantity,
                }),
            },
          ]
        );
        break;
      case 'Message':
        break;
    }
  }

  async function sendPrompt(overrideText?: string) {
    if (sending) return; // keyboard submit is not disabled by `sending`
    const text = (overrideText ?? input).trim() || (selectedImage ? 'Find products matching this image' : '');
    if (!text) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      imageUri: selectedImage?.uri,
    };
    const imgPayload = selectedImage;
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setSelectedImage(null);
    setSending(true);

    try {
      const history = turns
        .filter((t) => t.id !== 'welcome')
        .slice(-8)
        .map((t) => ({ role: t.role, content: t.content }));

      const { data } = await apiPost<PlatformAIResponse>('/ai/platform', {
        message: text,
        imageBase64: imgPayload?.base64,
        imageMimeType: imgPayload?.mimeType,
        history,
      });

      const assistantTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        actions: data.actions,
      };
      setTurns((prev) => [...prev, assistantTurn]);

      // Direct Navigation Execution per PRD 3.3
      const primaryNav = data.actions.find(
        (a) =>
          a.type === 'navigate_to_product' ||
          a.type === 'navigate_to_search' ||
          a.type === 'navigate_to_stores' ||
          a.type === 'navigate_to_store' ||
          a.type === 'open_cart' ||
          a.type === 'open_compare' ||
          a.type === 'add_to_cart'
      );
      if (primaryNav) {
        setTimeout(() => executeAction(primaryNav), 450);
      }
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Platform AI is temporarily unavailable.',
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Sparkles size={20} color={COLORS.primary} />
        <Text style={styles.headerTitle}>Platform AI Assistant</Text>
      </View>

      <FlatList
        data={turns}
        keyExtractor={(t) => t.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const isUser = item.role === 'user';
          return (
            <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
              {item.imageUri ? (
                <Image source={{ uri: item.imageUri }} style={styles.previewImg} />
              ) : null}
              <Text style={[styles.msgText, isUser ? { color: '#FFFFFF' } : null]}>
                {item.content}
              </Text>
              {item.actions && item.actions.length > 0 && (
                <View style={styles.actionsWrap}>
                  {item.actions.map((act, i) => (
                    <TouchableOpacity
                      key={i}
                      style={styles.actionPill}
                      onPress={() => executeAction(act)}
                    >
                      <Text style={styles.actionPillText}>
                        {ACTION_LABELS[act.type] ?? act.type.replace(/_/g, ' ')}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          );
        }}
      />

      <View style={styles.suggestionsRow}>
        {SUGGESTIONS.map((s) => (
          <TouchableOpacity
            key={s}
            style={styles.sugChip}
            onPress={() => void sendPrompt(s)}
            disabled={sending}
          >
            <Text style={styles.sugText}>{s}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {selectedImage && (
        <View style={styles.selectedImageBar}>
          <Image source={{ uri: selectedImage.uri }} style={styles.thumb} />
          <Text style={{ flex: 1, fontSize: 12, color: COLORS.inkSoft }}>Photo ready for visual search</Text>
          <TouchableOpacity onPress={() => setSelectedImage(null)}>
            <X size={18} color={COLORS.ink} />
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.composer}>
        <TouchableOpacity style={styles.mediaBtn} onPress={() => void pickImage(false)}>
          <ImageIcon size={20} color={COLORS.ink} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.mediaBtn} onPress={() => void pickImage(true)}>
          <Camera size={20} color={COLORS.ink} />
        </TouchableOpacity>
        <TextInput
          style={styles.input}
          placeholder="Ask or upload a product photo..."
          placeholderTextColor={COLORS.inkMuted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => void sendPrompt()}
        />
        <TouchableOpacity
          style={styles.sendBtn}
          onPress={() => void sendPrompt()}
          disabled={sending}
        >
          {sending ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Send size={18} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  list: { padding: 14, gap: 10 },
  bubble: { maxWidth: '86%', borderRadius: RADII.lg, padding: 12, gap: 8 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: COLORS.ink },
  bubbleBot: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  previewImg: { width: 180, height: 140, borderRadius: RADII.md },
  msgText: { fontSize: 14, color: COLORS.ink, lineHeight: 20 },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primarySoft,
  },
  actionPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'capitalize',
  },
  suggestionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sugChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sugText: { fontSize: 11, fontWeight: '600', color: COLORS.inkSoft },
  selectedImageBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.surfaceAlt,
  },
  thumb: { width: 42, height: 42, borderRadius: RADII.sm },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  mediaBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.ink,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
