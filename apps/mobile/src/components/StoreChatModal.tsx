import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Send, UserCheck, X } from 'lucide-react-native';
import type {
  ChatConversationDTO,
  ChatMessageDTO,
  StoreAISuggestedAction,
} from '@easyshop/shared';
import { apiGet, apiPost } from '../lib/api';
import { getSupabaseClient } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';
import { Badge } from './UIKit';

interface Props {
  visible: boolean;
  storeId: string;
  storeName: string;
  onClose: () => void;
  onRequireSignIn: () => void;
  onNavigateProduct: (productId: string) => void;
}

interface StoreChatPayload {
  conversation: ChatConversationDTO;
  messages: ChatMessageDTO[];
  storeAiConfig?: {
    enabled: boolean;
    personaName: string;
    tone: string;
  };
}

interface SendMessagePayload {
  conversation: ChatConversationDTO;
  userMessage?: ChatMessageDTO | null;
  assistantMessage?: ChatMessageDTO | null;
  messages?: ChatMessageDTO[];
  aiResult?: { suggestedActions?: StoreAISuggestedAction[] };
  aiResponse?: { suggestedActions?: StoreAISuggestedAction[] };
}

function mergeConversationMessages(
  prev: ChatMessageDTO[],
  incoming: Array<ChatMessageDTO | null | undefined>
): ChatMessageDTO[] {
  const byId = new Map<string, ChatMessageDTO>();
  for (const m of prev) byId.set(m.id, m);
  for (const m of incoming) {
    if (m && m.id) byId.set(m.id, m);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function StoreChatModal({
  visible,
  storeId,
  storeName,
  onClose,
  onRequireSignIn,
  onNavigateProduct,
}: Props) {
  const { user } = useAuth();
  const { addItem } = useCart();
  const [conversation, setConversation] = useState<ChatConversationDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [personaName, setPersonaName] = useState<string>('Store Concierge');
  const [suggestedActions, setSuggestedActions] = useState<StoreAISuggestedAction[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [addingActionIdx, setAddingActionIdx] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessageDTO>>(null);

  const loadChat = useCallback(
    async (silent = false) => {
      if (!visible) return;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        // Guest shoppers use the stable X-Guest-Token automatically attached by apiGet.
        const { data } = await apiGet<StoreChatPayload>(`/stores/${storeId}/chat`);
        setConversation(data.conversation);
        if ((data.messages?.length ?? 0) > 0) {
          setMessages(data.messages);
          void AsyncStorage.setItem(
            `esai_chat_${storeId}`,
            JSON.stringify({ messages: data.messages.slice(-100) })
          ).catch(() => {});
        }
        if (data.storeAiConfig?.personaName) {
          setPersonaName(data.storeAiConfig.personaName);
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to load store chat');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [visible, storeId]
  );

  // Owner directive 2026-12-07: chat history must survive closing the modal and
  // navigating away. Hydrate the cached thread before the server fetch so the
  // conversation is visible instantly, and never let an empty server response
  // wipe a non-empty cache (offline-friendly). Server messages always win when
  // present.
  useEffect(() => {
    if (!visible) return;
    const cacheKey = `esai_chat_${storeId}`;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(cacheKey);
        if (raw) {
          const cached = JSON.parse(raw) as { messages?: unknown[] };
          const cachedMsgs = Array.isArray(cached.messages) ? cached.messages : [];
          if (cachedMsgs.length > 0) {
            setMessages((prev) => (prev.length > 0 ? prev : (cachedMsgs as typeof messages)));
          }
        }
      } catch {}
    })();
    void loadChat(false);
    const timer = setInterval(() => {
      void loadChat(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [visible, storeId, loadChat]);

  useEffect(() => {
    if (!visible || messages.length === 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [visible, messages.length]);

  useEffect(() => {
    if (!visible || !user || !conversation?.id) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`mobile-chat-${conversation.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `conversation_id=eq.${conversation.id}`,
        },
        () => {
          void loadChat(true);
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [visible, user, conversation?.id, loadChat]);

  async function sendMessage(requestHuman = false) {
    if (sending) return;
    const draft = input;
    const text = draft.trim() || (requestHuman ? 'I would like to speak with the store owner.' : '');
    if (!text) return;
    setSending(true);
    setError(null);
    if (!requestHuman) setInput('');
    try {
      const { data } = await apiPost<SendMessagePayload>(`/stores/${storeId}/chat/messages`, {
        content: text,
        requestHuman,
      });
      setConversation(data.conversation);
      const returnedMsgs = [
        ...(data.messages ?? []),
        data.userMessage,
        data.assistantMessage,
      ];
      if (returnedMsgs.some(Boolean)) {
        setMessages((prev) => {
          const next = mergeConversationMessages(prev, returnedMsgs);
          // Persist locally-sent turns immediately so a fast close/navigation
          // never loses them (owner directive: history must survive anything).
          if (next.length > 0) {
            void AsyncStorage.setItem(
              `esai_chat_${storeId}`,
              JSON.stringify({ messages: next.slice(-100) })
            ).catch(() => {});
          }
          return next;
        });
      } else {
        await loadChat(true);
      }
      const actions = data.aiResult?.suggestedActions ?? data.aiResponse?.suggestedActions;
      if (actions) {
        setSuggestedActions(actions);
      }
    } catch (err) {
      if (!requestHuman && draft.trim()) {
        setInput((current) => (current ? current : draft));
      }
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  async function handleSuggestedAction(act: StoreAISuggestedAction, idx: number) {
    if (act.type === 'request_human_handoff') {
      await sendMessage(true);
      return;
    }
    if (act.type === 'view_product' && typeof act.payload.productId === 'string') {
      onClose();
      onNavigateProduct(act.payload.productId);
      return;
    }
    if (act.type === 'prepare_add_to_cart' && typeof act.payload.productId === 'string') {
      if (addingActionIdx !== null) return;
      setAddingActionIdx(idx);
      setError(null);
      try {
        await addItem({ productId: act.payload.productId, quantity: 1 });
        setSuggestedActions((prev) => prev.filter((a) => a !== act));
        Alert.alert('Added to cart', `${act.label || 'Product'} has been added to your shopping cart.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to add suggested item to cart');
      } finally {
        setAddingActionIdx(null);
      }
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{personaName || `${storeName} Concierge`}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
              <Badge
                label={
                  conversation?.mode === 'human'
                    ? 'Human Owner Active'
                    : conversation?.mode === 'escalated'
                      ? 'Escalated to Seller'
                      : `${personaName} Active`
                }
                tone={conversation?.mode === 'human' ? 'success' : 'primary'}
              />
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close chat">
            <X size={22} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        {!user && (
          <View style={styles.guestBar}>
            <Text style={styles.guestText}>
              Guest chat session active. No sign-up required.
            </Text>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onRequireSignIn();
              }}
              accessibilityRole="button"
            >
              <Text style={styles.guestLink}>Sign in</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading && messages.length === 0 ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Connecting to {storeName}...</Text>
          </View>
        ) : (
          <>
            <View style={styles.handoffBar}>
              <Text style={styles.handoffText}>Need direct help?</Text>
              <TouchableOpacity
                style={styles.handoffBtn}
                onPress={() => void sendMessage(true)}
                disabled={sending}
                accessibilityRole="button"
              >
                <UserCheck size={14} color={COLORS.primary} />
                <Text style={styles.handoffBtnText}>Talk to Human Owner</Text>
              </TouchableOpacity>
            </View>
            {error ? <Text style={styles.errBanner}>{error}</Text> : null}
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(m) => m.id}
              contentContainerStyle={styles.msgList}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
              ListEmptyComponent={
                <Text style={styles.emptyChat}>
                  Ask about products, wholesale pricing, shipping, or booking slots with {storeName}.
                </Text>
              }
              renderItem={({ item }) => {
                const isCustomer = item.senderRole === 'customer';
                return (
                  <View style={[styles.bubble, isCustomer ? styles.bubbleUser : styles.bubbleBot]}>
                    <Text style={[styles.senderTag, isCustomer ? { color: '#CBD5E1' } : null]}>
                      {isCustomer
                        ? 'You'
                        : item.senderRole === 'seller'
                          ? `${storeName} Owner`
                          : item.senderRole === 'system'
                            ? 'System'
                            : personaName}
                    </Text>
                    <Text style={[styles.msgText, isCustomer ? { color: '#FFFFFF' } : null]}>
                      {item.content}
                    </Text>
                  </View>
                );
              }}
            />
            {suggestedActions.length > 0 && (
              <View style={styles.actionRow}>
                {suggestedActions.map((act, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={[styles.actionChip, addingActionIdx === idx ? { opacity: 0.6 } : null]}
                    disabled={addingActionIdx !== null}
                    onPress={() => void handleSuggestedAction(act, idx)}
                  >
                    <Text style={styles.actionChipText}>
                      {addingActionIdx === idx ? 'Adding...' : act.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <View style={styles.composer}>
              <TextInput
                style={styles.input}
                placeholder="Ask a question..."
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => void sendMessage(false)}
              />
              <TouchableOpacity
                style={[styles.sendBtn, sending ? { opacity: 0.65 } : null]}
                onPress={() => void sendMessage(false)}
                disabled={sending}
                accessibilityLabel="Send message"
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Send size={18} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    paddingTop: 52,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  closeBtn: { padding: 6 },
  guestBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  guestText: { fontSize: 12, color: COLORS.inkMuted },
  guestLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  loadingText: { fontSize: 13, color: COLORS.inkMuted },
  handoffBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.surfaceAlt,
  },
  handoffText: { fontSize: 12, color: COLORS.inkSoft },
  handoffBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  handoffBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  errBanner: {
    padding: 10,
    backgroundColor: COLORS.dangerSoft,
    color: COLORS.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  msgList: { padding: 16, gap: 10 },
  emptyChat: { color: COLORS.inkMuted, textAlign: 'center', marginTop: 40, fontSize: 14 },
  bubble: {
    maxWidth: '82%',
    padding: 12,
    borderRadius: RADII.md,
    gap: 4,
  },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: COLORS.ink },
  bubbleBot: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  senderTag: { fontSize: 10, fontWeight: '700', color: COLORS.inkMuted, textTransform: 'uppercase' },
  msgText: { fontSize: 14, color: COLORS.ink, lineHeight: 20 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primarySoft,
  },
  actionChipText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    paddingBottom: 28,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
