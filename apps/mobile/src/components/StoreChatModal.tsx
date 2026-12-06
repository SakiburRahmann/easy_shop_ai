import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { Bot, Send, UserCheck, X } from 'lucide-react-native';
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
import { Badge, PrimaryButton } from './UIKit';

interface Props {
  visible: boolean;
  storeId: string;
  storeName: string;
  onClose: () => void;
  onRequireSignIn: () => void;
  onNavigateProduct: (productId: string) => void;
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
  const [suggestedActions, setSuggestedActions] = useState<StoreAISuggestedAction[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [addingActionIdx, setAddingActionIdx] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessageDTO>>(null);

  const loadChat = useCallback(async () => {
    if (!user || !visible) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<{
        conversation: ChatConversationDTO;
        messages: ChatMessageDTO[];
      }>(`/stores/${storeId}/chat`);
      setConversation(data.conversation);
      setMessages(data.messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load store chat');
    } finally {
      setLoading(false);
    }
  }, [user, visible, storeId]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    if (!visible || messages.length === 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [visible, messages.length]);

  useEffect(() => {
    if (!visible || !conversation?.id) return;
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
          void loadChat();
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [visible, conversation?.id, loadChat]);

  async function sendMessage(requestHuman = false) {
    if (sending) return;
    const draft = input;
    const text = draft.trim() || (requestHuman ? 'I would like to speak with the store owner.' : '');
    if (!text) return;
    setSending(true);
    setError(null);
    if (!requestHuman) setInput('');
    try {
      const { data } = await apiPost<{
        conversation: ChatConversationDTO;
        messages?: ChatMessageDTO[];
        aiResult?: { suggestedActions?: StoreAISuggestedAction[] };
        aiResponse?: { suggestedActions?: StoreAISuggestedAction[] };
      }>(`/stores/${storeId}/chat/messages`, {
        content: text,
        requestHuman,
      });
      setConversation(data.conversation);
      const actions = data.aiResult?.suggestedActions ?? data.aiResponse?.suggestedActions;
      if (actions) {
        setSuggestedActions(actions);
      }
      await loadChat();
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
            <Text style={styles.title}>{storeName} Concierge</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
              <Badge
                label={
                  conversation?.mode === 'human'
                    ? 'Human Owner Active'
                    : conversation?.mode === 'escalated'
                      ? 'Escalated to Seller'
                      : 'Store AI Active'
                }
                tone={conversation?.mode === 'human' ? 'success' : 'primary'}
              />
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close chat">
            <X size={22} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        {!user ? (
          <View style={styles.authGate}>
            <Bot size={40} color={COLORS.primary} />
            <Text style={styles.gateTitle}>Sign in to chat with {storeName}</Text>
            <Text style={styles.gateSub}>
              Signed-in shoppers can ask Store AI about stock, sizing, orders, or request the human store owner anytime.
            </Text>
            <PrimaryButton
              label="Sign In / Create Account"
              onPress={() => {
                onClose();
                onRequireSignIn();
              }}
              style={{ marginTop: 12, width: '100%' }}
            />
          </View>
        ) : loading && messages.length === 0 ? (
          <View style={styles.authGate}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        ) : (
          <>
            <View style={styles.handoffBar}>
              <Text style={styles.handoffText}>Need direct help?</Text>
              <TouchableOpacity
                style={styles.handoffBtn}
                onPress={() => void sendMessage(true)}
                disabled={sending}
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
                  Ask about products, wholesale pricing, shipping, or your orders with {storeName}.
                </Text>
              }
              renderItem={({ item }) => {
                const isCustomer = item.senderRole === 'customer';
                return (
                  <View style={[styles.bubble, isCustomer ? styles.bubbleUser : styles.bubbleBot]}>
                    <Text style={styles.senderTag}>
                      {isCustomer
                        ? 'You'
                        : item.senderRole === 'seller'
                          ? `${storeName} Owner`
                          : item.senderRole === 'system'
                            ? 'System'
                            : 'Store AI'}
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
                style={styles.sendBtn}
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
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  gateTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink, textAlign: 'center' },
  gateSub: { fontSize: 14, color: COLORS.inkMuted, textAlign: 'center', lineHeight: 20 },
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
    borderRadius: RADII.pill,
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
    borderRadius: RADII.lg,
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
    borderRadius: RADII.pill,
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
    borderRadius: RADII.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
