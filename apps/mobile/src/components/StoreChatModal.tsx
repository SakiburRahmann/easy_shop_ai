import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Animated,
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
import { CheckCircle2, Send, Sparkles, UserCheck, X } from 'lucide-react-native';
import type {
  ChatConversationDTO,
  ChatMessageDTO,
  StoreAISuggestedAction,
  StoreAIResponse,
} from '@easyshop/shared';
import { buildStoreAiFallbackTurn } from '@easyshop/shared';
import { apiGet, apiPost } from '../lib/api';
import {
  formatChatRoleLabel,
  getStoreChatStarterPrompts,
  mergeConversationMessages,
} from '../lib/chat-and-booking-helpers';
import {
  buildStoreChatCacheKey,
  legacyStoreChatCacheKey,
  parseStoreChatCache,
  serializeStoreChatCache,
} from '../lib/chat-cache';
import { useEntrance } from '../lib/motion';
import { getSupabaseClient } from '../lib/supabase';
import {
  isRealtimeDegraded,
  isRealtimeLive,
  resolveChatPollIntervalMs,
} from '../lib/chat-polling';
import { isNearChatBottom } from '../lib/chat-scroll';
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
  aiResult?: StoreAIResponse;
  aiResponse?: { suggestedActions?: StoreAISuggestedAction[] };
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
  const bodyEntrance = useEntrance({ delayMs: 40 });
  const [conversation, setConversation] = useState<ChatConversationDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [personaName, setPersonaName] = useState<string>('Store Concierge');
  const [suggestedActions, setSuggestedActions] = useState<StoreAISuggestedAction[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [addingActionIdx, setAddingActionIdx] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  // Audit D4: realtime channel health drives the polling fallback.
  const [rtSubscribed, setRtSubscribed] = useState(false);
  const [connDegraded, setConnDegraded] = useState(false);
  const listRef = useRef<FlatList<ChatMessageDTO>>(null);
  // The cache identity (store + user/guest) whose data currently occupies the
  // component state. When it changes (sign-in/out or store switch while the
  // modal stays mounted), the state is reset so one identity's conversation
  // can never render inside another identity's view (audit D1, PR #295).
  const lastCacheKeyRef = useRef<string | null>(null);
  // Audit D6: whether the reader is near the live tail (tracked on scroll —
  // a ref, not state, so scroll events never re-render the modal).
  const nearBottomRef = useRef(true);

  const starterPrompts = useMemo(() => getStoreChatStarterPrompts(storeName), [storeName]);

  // Identity-scoped cache (audit D1, PR #295): the server keys conversations by
  // customer_id (signed-in) or the device's stable guest token, so the offline
  // cache must be namespaced the same way. A per-store key let one identity's
  // history render inside another identity's chat view on the same device.
  const cacheKey = buildStoreChatCacheKey(storeId, { userId: user?.id ?? null });

  const persistCache = useCallback(
    (conversationId: string | null, msgs: ChatMessageDTO[]) => {
      void AsyncStorage.setItem(cacheKey, serializeStoreChatCache(conversationId, msgs)).catch(
        () => {}
      );
    },
    [cacheKey]
  );

  const loadChat = useCallback(
    async (silent = false) => {
      if (!visible) return;
      if (!silent) {
        setLoading(true);
        setError(null);
        // Audit D9: a fresh open is a fresh context — AI chips from a previous
        // store/conversation must never survive into this one. Silent
        // catch-up refreshes keep the current chips.
        setSuggestedActions([]);
      }
      try {
        const { data } = await apiGet<StoreChatPayload>(`/stores/${storeId}/chat`);
        setConversation(data.conversation);
        if ((data.messages?.length ?? 0) > 0) {
          setMessages(data.messages);
          persistCache(data.conversation.id, data.messages);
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
    [visible, storeId, persistCache]
  );

  useEffect(() => {
    if (!visible) return;
    setStatusNotice(null);
    if (lastCacheKeyRef.current !== cacheKey) {
      lastCacheKeyRef.current = cacheKey;
      setMessages([]);
      setConversation(null);
      setSuggestedActions([]);
    }
    void (async () => {
      try {
        // Drop the pre-D1 per-store record when found: it can belong to a
        // different identity, so it is never hydrated, only purged.
        const legacyKey = legacyStoreChatCacheKey(storeId);
        const legacy = await AsyncStorage.getItem(legacyKey);
        if (legacy !== null) {
          void AsyncStorage.removeItem(legacyKey).catch(() => {});
        }
        const raw = await AsyncStorage.getItem(cacheKey);
        const cached = parseStoreChatCache(raw);
        if (cached && cached.messages.length > 0) {
          setMessages((prev) => (prev.length > 0 ? prev : cached.messages));
        }
      } catch {
        // cache read is best-effort; a corrupt entry is equivalent to no cache
      }
    })();
    void loadChat(false);
    // cacheKey included: an identity change (user id) must re-hydrate the
    // right cache entry — the lastCacheKeyRef guard above resets state first.
  }, [visible, storeId, cacheKey, loadChat]);

  // Audit D4: polling is the FALLBACK transport, not a constant companion.
  // Signed-in + channel live -> no poll at all; signed-in degraded -> 15s
  // backoff; guest -> 5s (guests have no realtime by design, see chat-polling.ts).
  useEffect(() => {
    if (!visible) return;
    const pollMs = resolveChatPollIntervalMs({
      signedIn: Boolean(user),
      realtimeSubscribed: rtSubscribed,
    });
    if (pollMs === 0) return;
    const timer = setInterval(() => {
      void loadChat(true);
    }, pollMs);
    return () => clearInterval(timer);
  }, [visible, storeId, cacheKey, user, rtSubscribed, loadChat]);

  useEffect(() => {
    if (!visible || messages.length === 0) return;
    // Audit D6: follow the tail only while the reader is already near it.
    // A customer scrolled up reading history is never yanked down by a
    // background poll or an incoming message (they get the unread content on
    // their next manual scroll — standard chat behavior).
    if (!nearBottomRef.current) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [visible, messages.length]);

  const handleChatScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
    nearBottomRef.current = isNearChatBottom({
      offsetY: e.nativeEvent.contentOffset.y,
      contentHeight: e.nativeEvent.contentSize.height,
      viewportHeight: e.nativeEvent.layoutMeasurement.height,
    });
  }, []);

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
      .subscribe((status) => {
        // Audit D4: realtime failures were previously swallowed — the poll kept
        // running with no backoff and the customer never knew. Degrade loudly.
        if (isRealtimeLive(status)) {
          setRtSubscribed(true);
          setConnDegraded(false);
          void loadChat(true); // catch up on anything missed while offline
        } else if (isRealtimeDegraded(status)) {
          setRtSubscribed(false);
          setConnDegraded(true);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
      setRtSubscribed(false);
      setConnDegraded(false);
    };
  }, [visible, user, conversation?.id, loadChat]);

  async function sendMessage(requestHuman = false, overrideContent?: string) {
    if (sending) return;
    const draft = overrideContent !== undefined ? overrideContent : input;
    const text = draft.trim() || (requestHuman ? 'I would like to speak with the store owner.' : '');
    if (!text) return;
    setSending(true);
    setError(null);
    setStatusNotice(null);
    if (!requestHuman && overrideContent === undefined) setInput('');
    try {
      const { data } = await apiPost<SendMessagePayload>(`/stores/${storeId}/chat/messages`, {
        content: text,
        requestHuman,
      });
      setConversation(data.conversation);
      // Silent assistant-insert failure path: assistantMessage is null while
      // aiResult.reply still carries the full AI reply (takeover / AI-disabled
      // turns return NO aiResult, so the fallback never misfires there).
      const fallbackTurn = buildStoreAiFallbackTurn(data, data.conversation.id);
      const returnedMsgs = [
        ...(data.messages ?? []),
        data.userMessage,
        data.assistantMessage ?? fallbackTurn,
      ];
      if (returnedMsgs.some(Boolean)) {
        setMessages((prev) => {
          const next = mergeConversationMessages(prev, returnedMsgs);
          if (next.length > 0) {
            persistCache(data.conversation.id, next);
          }
          return next;
        });
      } else {
        await loadChat(true);
      }
      const actions = data.aiResult?.suggestedActions ?? data.aiResponse?.suggestedActions;
      // Audit D9: replace, don't just set — chips belong to the AI turn that
      // produced them; a reply without actions must clear the stale ones.
      setSuggestedActions(actions ?? []);
      if (requestHuman) {
        setStatusNotice(`Escalated to ${storeName} owner for direct reply.`);
      }
    } catch (err) {
      if (!requestHuman && overrideContent === undefined && draft.trim()) {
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
        setStatusNotice(`Added ${act.label || 'item'} to your cart.`);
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
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityLabel="Close chat"
            accessibilityRole="button"
          >
            <X size={22} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        {!user && (
          <View style={styles.guestBar}>
            <Text style={styles.guestText}>Guest chat session active. No sign-up required.</Text>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onRequireSignIn();
              }}
              accessibilityRole="button"
              accessibilityLabel="Sign in to sync chat"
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
          <Animated.View
            style={[
              { flex: 1 },
              {
                opacity: bodyEntrance.style.opacity,
                transform: [{ translateY: bodyEntrance.style.translateY }],
              },
            ]}
          >
            <View style={styles.handoffBar}>
              <Text style={styles.handoffText}>Need direct help?</Text>
              <TouchableOpacity
                style={styles.handoffBtn}
                onPress={() => void sendMessage(true)}
                disabled={sending}
                accessibilityRole="button"
                accessibilityLabel="Talk to human store owner"
              >
                <UserCheck size={14} color={COLORS.primary} />
                <Text style={styles.handoffBtnText}>Talk to Human Owner</Text>
              </TouchableOpacity>
            </View>

            {error ? <Text style={styles.errBanner}>{error}</Text> : null}

            {statusNotice ? (
              <View style={styles.noticeBanner}>
                <CheckCircle2 size={14} color={COLORS.success} />
                <Text style={styles.noticeText}>{statusNotice}</Text>
              </View>
            ) : null}

            {/* Audit D4: realtime is degraded — say so, quietly, no alarm copy. */}
            {connDegraded ? (
              <View style={styles.noticeBanner}>
                <ActivityIndicator size="small" color={COLORS.inkMuted} />
                <Text style={styles.noticeText}>Connection unstable — retrying…</Text>
              </View>
            ) : null}

            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(m) => m.id}
              contentContainerStyle={styles.msgList}
              onContentSizeChange={() => {
                // Audit D6: same near-bottom rule for re-measures — a row
                // resize must not steal the reader's position either. The
                // ref starts true, so the FIRST render still lands at the
                // bottom of the freshly opened conversation.
                if (nearBottomRef.current) {
                  listRef.current?.scrollToEnd({ animated: false });
                }
              }}
              onScroll={handleChatScroll}
              scrollEventThrottle={100}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <View style={styles.emptyIcon}>
                    <Sparkles size={20} color={COLORS.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>Ask {personaName}</Text>
                  <Text style={styles.emptyChat}>
                    Ask about products, wholesale pricing, shipping, or booking slots with{' '}
                    {storeName}.
                  </Text>
                  <View style={styles.starterGrid}>
                    {starterPrompts.map((prompt) => (
                      <TouchableOpacity
                        key={prompt}
                        style={styles.starterChip}
                        disabled={sending}
                        onPress={() => void sendMessage(false, prompt)}
                        accessibilityRole="button"
                        accessibilityLabel={`Send prompt: ${prompt}`}
                      >
                        <Text style={styles.starterChipText}>{prompt}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              }
              ListFooterComponent={
                sending ? (
                  <View style={[styles.bubble, styles.bubbleBot, styles.thinkingBubble]}>
                    <ActivityIndicator size="small" color={COLORS.primary} />
                    <Text style={styles.thinkingText}>
                      {personaName} is checking {storeName}...
                    </Text>
                  </View>
                ) : null
              }
              renderItem={({ item }) => {
                const isCustomer = item.senderRole === 'customer';
                return (
                  <View style={[styles.bubble, isCustomer ? styles.bubbleUser : styles.bubbleBot]}>
                    <Text style={[styles.senderTag, isCustomer ? { color: '#CBD5E1' } : null]}>
                      {formatChatRoleLabel(item.senderRole, storeName, personaName)}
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
                    key={`${act.type}-${idx}`}
                    style={[styles.actionChip, addingActionIdx === idx ? { opacity: 0.6 } : null]}
                    disabled={addingActionIdx !== null}
                    onPress={() => void handleSuggestedAction(act, idx)}
                    accessibilityRole="button"
                    accessibilityLabel={act.label}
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
                placeholderTextColor={COLORS.inkMuted}
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => void sendMessage(false)}
                accessibilityLabel="Message input"
              />
              <TouchableOpacity
                style={[styles.sendBtn, sending || !input.trim() ? { opacity: 0.65 } : null]}
                onPress={() => void sendMessage(false)}
                disabled={sending || !input.trim()}
                accessibilityLabel="Send message"
                accessibilityRole="button"
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Send size={18} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>
          </Animated.View>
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
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.successSoft,
  },
  noticeText: { fontSize: 12, fontWeight: '600', color: COLORS.success },
  msgList: { padding: 16, gap: 10 },
  emptyWrap: {
    alignItems: 'center',
    paddingTop: 28,
    paddingHorizontal: 12,
    gap: 8,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  emptyChat: { color: COLORS.inkMuted, textAlign: 'center', fontSize: 13, lineHeight: 19 },
  starterGrid: { width: '100%', gap: 8, marginTop: 12 },
  starterChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  starterChipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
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
  thinkingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  thinkingText: { fontSize: 12, color: COLORS.inkMuted, fontWeight: '600' },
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
    color: COLORS.ink,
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
