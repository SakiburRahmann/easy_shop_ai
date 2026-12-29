'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bot,
  CheckCircle2,
  Send,
  ShoppingBag,
  UserCheck,
  X,
} from 'lucide-react';
import type { ChatConversationDTO, ChatMessageDTO, ProductDTO, StoreDTO } from '@easyshop/shared';
import { buildStoreAiFallbackTurn } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { ApiClientError } from '@/lib/api-client';
import {
  fetchCustomerStoreChat,
  sendCustomerStoreChatMessage,
} from '@/lib/studio-api';
import { mergeStoreChatTurn } from '@/lib/storefront-helpers';

interface StoreChatWidgetProps {
  store: StoreDTO;
  products: ProductDTO[];
  personaName?: string;
  accentColor?: string;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart?: (product: ProductDTO) => Promise<void> | void;
  demoMode?: boolean;
  /** Height of UI already docked at the viewport bottom (the consent banner). */
  bottomInset?: number;
}

interface SuggestedAction {
  type: string;
  label: string;
  payload?: Record<string, unknown>;
}

export function StoreChatWidget({
  store,
  products,
  personaName = 'Store AI Concierge',
  accentColor = '#717fe0',
  isOpen,
  onClose,
  onAddToCart,
  demoMode = false,
  bottomInset = 0,
}: StoreChatWidgetProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ChatConversationDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [needsLoginForHuman, setNeedsLoginForHuman] = useState(false);
  const [confirmedActions, setConfirmedActions] = useState<Record<string, boolean>>({});
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // 2026-12-07: chat history must survive closing the widget
  // and navigating the site. Per-store localStorage cache is hydrated on open
  // and synced whenever a newer conversation arrives; an empty server response
  // never wipes a non-empty cache.
  useEffect(() => {
    if (!isOpen) return;
    const cacheKey = `esai_chat_${store.id}`;
    let cached: { messages?: ChatMessageDTO[] } = {};
    try {
      cached = JSON.parse(window.localStorage.getItem(cacheKey) ?? '{}');
    } catch {
      // localStorage can be unavailable (private mode); cache is best-effort
    }
    const cachedMsgs = Array.isArray(cached.messages) ? cached.messages : [];
    if (cachedMsgs.length > 0) {
      setMessages((prev) => (prev.length > 0 ? prev : cachedMsgs));
    }
    return () => {};
  }, [isOpen, store.id]);

  const persistChat = useCallback(
    (msgs: ChatMessageDTO[]) => {
      try {
        window.localStorage.setItem(
          `esai_chat_${store.id}`,
          JSON.stringify({ messages: msgs.slice(-100) })
        );
      } catch {
      // localStorage can be unavailable (private mode); cache is best-effort
    }
    },
    [store.id]
  );

  const loadChat = useCallback(async () => {
    if (demoMode && !user) {
      setConversation((prev) =>
        prev ?? {
          id: `demo-chat-${store.id}`,
          storeId: store.id,
          customerId: 'demo-user',
          storeName: store.name,
          storeSlug: store.slug,
          mode: 'ai',
          escalatedReason: null,
          unreadBySeller: 0,
          unreadByCustomer: 0,
          lastMessageAt: new Date().toISOString(),
        }
      );
      setMessages((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                id: 'demo-welcome',
                conversationId: `demo-chat-${store.id}`,
                senderId: null,
                senderRole: 'store_ai',
                content: `Hello! I'm ${personaName} for ${store.name}. Ask about stock, sizing, digital delivery, or click "Talk to Human Owner" anytime.`,
                metadata: {
                  suggestedActions: products[0]
                    ? [
                        {
                          type: 'prepare_add_to_cart',
                          label: `Add ${products[0].title} to Cart`,
                          payload: { productId: products[0].id },
                        },
                      ]
                    : [],
                },
                createdAt: new Date().toISOString(),
              },
            ]
      );
      return;
    }

    setLoadingChat(true);
    setChatError(null);
    try {
      const data = await fetchCustomerStoreChat(store.id);
      setConversation(data.conversation);
      if ((data.messages?.length ?? 0) > 0) {
        setMessages(data.messages);
        persistChat(data.messages);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not load store chat');
    } finally {
      setLoadingChat(false);
    }
  }, [demoMode, user, store.id, store.name, store.slug, personaName, products, persistChat]);

  useEffect(() => {
    if (isOpen) {
      void loadChat();
    }
  }, [isOpen, loadChat]);

  // Dialog semantics (WCAG 2.1.2): Escape closes, focus moves into the panel
  // on open and returns to the previously-focused element (the launcher
  // button, owned by the page) on close. Never steals focus on initial mount.
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current && restoreFocusRef.current instanceof HTMLElement) {
        restoreFocusRef.current.focus();
      }
      wasOpenRef.current = false;
      return;
    }
    wasOpenRef.current = true;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || (demoMode && !user)) return;
    const timer = setInterval(() => {
      void fetchCustomerStoreChat(store.id)
        .then((d) => {
          setConversation(d.conversation);
          setMessages((prev) => {
            // Full-list refresh from the server, EXCEPT client-synthesized
            // fallback rows (aiResult.reply rendered when the assistant insert
            // silently failed) — those never exist server-side and would
            // otherwise flash-vanish on the next 5s tick. Server rows always
            // win on id collisions; stable sort keeps chronological order.
            const fallbacks = prev.filter(
              (m) =>
                m.metadata?.synthesizedFallback === true &&
                !d.messages.some((s) => s.id === m.id)
            );
            if (fallbacks.length === 0) return d.messages;
            return [...d.messages, ...fallbacks].sort((a, b) =>
              a.createdAt.localeCompare(b.createdAt)
            );
          });
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [isOpen, demoMode, user, store.id]);

  useEffect(() => {
    if (isOpen && messages.length > 0) persistChat(messages);
  }, [isOpen, messages, persistChat]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isOpen]);

  const handleSend = async (opts?: { overrideText?: string; requestHuman?: boolean }) => {
    const content = (opts?.overrideText ?? draft).trim();
    if (!content) return;

    setSending(true);
    setChatError(null);
    if (!opts?.overrideText) setDraft('');

    if (demoMode && !user) {
      const userMsg: ChatMessageDTO = {
        id: `m-${Date.now()}`,
        conversationId: `demo-chat-${store.id}`,
        senderId: 'demo-user',
        senderRole: 'customer',
        content,
        metadata: {},
        createdAt: new Date().toISOString(),
      };
      const isHuman = Boolean(opts?.requestHuman);
      const replyText = isHuman
        ? `I've let the ${store.name} owner know you'd like to talk with them — meanwhile I can keep helping!`
        : products[0]
          ? `We have ${products[0].title} available (${products[0].stockQty} in stock). Would you like me to prepare it for your cart?`
          : `Thanks for reaching out to ${store.name}! Ask anything about our catalog or request the owner directly.`;

      const aiMsg: ChatMessageDTO = {
        id: `m-ai-${Date.now() + 1}`,
        conversationId: `demo-chat-${store.id}`,
        senderId: null,
        senderRole: 'store_ai',
        content: replyText,
        metadata:
          !isHuman && products[0]
            ? {
                suggestedActions: [
                  {
                    type: 'prepare_add_to_cart',
                    label: `Confirm Add ${products[0].title}`,
                    payload: { productId: products[0].id },
                  },
                ],
              }
            : {},
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg, aiMsg]);
      // Demo mirrors production (2026-12-07): requesting the
      // owner notifies them but the AI keeps answering — mode stays 'ai'.
      setSending(false);
      return;
    }

    try {
      const data = await sendCustomerStoreChatMessage(store.id, {
        content,
        requestHuman: Boolean(opts?.requestHuman),
      });
      if (data.conversation) {
        setConversation(data.conversation);
      }
      setMessages((prev) => mergeStoreChatTurn(prev, data));
      // Silent assistant-insert failure path: the API could not persist the AI
      // reply, but aiResult.reply still carries the full text. Takeover /
      // AI-disabled turns return NO aiResult, so this never misfires there.
      const fallbackTurn = buildStoreAiFallbackTurn(
        data,
        data.conversation?.id ?? conversation?.id ?? ''
      );
      if (fallbackTurn) setMessages((prev) => [...prev, fallbackTurn]);
    } catch (err) {
      // 2026-12-07: human handoff requires a signed-in
      // account (guests keep AI chat). Surface a sign-in CTA for that case.
      if (err instanceof ApiClientError && err.code === 'CHAT_HUMAN_LOGIN_REQUIRED') {
        setNeedsLoginForHuman(true);
        setChatError(err.message);
      } else {
        setChatError(err instanceof Error ? err.message : 'Message failed to send');
      }
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (msgId: string, actionIdx: number, action: SuggestedAction) => {
    const key = `${msgId}-${actionIdx}`;
    if (actionBusyKey === key || confirmedActions[key]) return;
    if (action.type === 'prepare_add_to_cart' && action.payload?.productId && onAddToCart) {
      const prod = products.find((p) => p.id === action.payload?.productId);
      if (prod) {
        setActionBusyKey(key);
        try {
          await onAddToCart(prod);
          setConfirmedActions((prev) => ({ ...prev, [key]: true }));
        } finally {
          setActionBusyKey(null);
        }
        return;
      }
    }
    if (action.type === 'request_human_handoff') {
      setActionBusyKey(key);
      try {
        await handleSend({ overrideText: 'Please connect me with a human store owner.', requestHuman: true });
        setConfirmedActions((prev) => ({ ...prev, [key]: true }));
      } finally {
        setActionBusyKey(null);
      }
      return;
    }
    if (action.type === 'view_product') {
      const targetSlug =
        typeof action.payload?.slug === 'string' && action.payload.slug.trim()
          ? action.payload.slug.trim()
          : products.find((p) => p.id === action.payload?.productId)?.slug;
      if (targetSlug) {
        router.push(`/product/${encodeURIComponent(targetSlug)}`);
      }
    }
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <motion.aside
          ref={panelRef}
          tabIndex={-1}
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="fixed right-4 z-50 flex h-[560px] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl outline-none"
          style={{ bottom: bottomInset + 16 }}
          role="dialog"
          aria-modal="true"
          aria-label="Storefront Chat"
        >
          {/* Chat Header */}
          <div
            className="flex items-center justify-between px-4 py-3.5 text-white"
            style={{ backgroundColor: accentColor }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {conversation?.mode === 'human' ? (
                  <UserCheck className="h-4 w-4 shrink-0" />
                ) : (
                  <Bot className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate text-sm font-semibold">{personaName}</span>
              </div>
              <p className="text-[11px] text-white/80 truncate">
                {conversation?.mode === 'human'
                  ? 'Live Human Owner Active'
                  : conversation?.mode === 'escalated'
                    ? 'Escalated — Seller Notified'
                    : `${store.name} Assistant`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              aria-label="Close Store Chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

              {/* Human Handoff Action Strip */}
              <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-4 py-2 text-xs">
                <span className="text-zinc-600">
                  {conversation?.mode === 'human'
                    ? 'Connected directly with the store owner.'
                    : conversation?.mode === 'escalated'
                      ? 'Waiting for store owner takeover.'
                      : user
                        ? 'Powered by Store AI'
                        : 'Powered by Store AI · guest mode — no account needed'}
                </span>
                {conversation?.mode === 'ai' ? (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      handleSend({
                        overrideText: 'I would like to talk to the human store owner.',
                        requestHuman: true,
                      })
                    }
                    className="font-semibold text-accent underline underline-offset-4 hover:opacity-75 cursor-pointer"
                  >
                    Talk to Human Owner
                  </button>
                ) : null}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/50">
                {loadingChat ? (
                  <p className="text-xs text-zinc-500 text-center py-6">Loading conversation...</p>
                ) : null}
                {messages.map((msg) => {
                  const isCustomer = msg.senderRole === 'customer';
                  const suggestedActions = Array.isArray(msg.metadata?.suggestedActions)
                    ? (msg.metadata.suggestedActions as SuggestedAction[])
                    : [];

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-600">
                        {msg.senderRole === 'customer'
                          ? 'You'
                          : msg.senderRole === 'seller'
                            ? `${store.name} Owner`
                            : msg.senderRole === 'system'
                              ? 'Store System'
                              : personaName}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                          isCustomer
                            ? 'bg-ink text-white'
                            : msg.senderRole === 'seller'
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-950'
                              : 'border border-zinc-200 bg-white text-zinc-800 shadow-xs'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                        {suggestedActions.length > 0 ? (
                          <div className="mt-2.5 space-y-1.5 border-t border-zinc-100 pt-2">
                            {suggestedActions.map((act, idx) => {
                              const confirmed = confirmedActions[`${msg.id}-${idx}`];
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={confirmed || actionBusyKey === `${msg.id}-${idx}`}
                                  onClick={() => handleConfirmAction(msg.id, idx, act)}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-60 cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 truncate">
                                    {confirmed ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    ) : (
                                      <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                                    )}
                                    <span className="truncate">{confirmed ? 'Confirmed' : act.label}</span>
                                  </span>
                                  {!confirmed ? (
                                    <span className="text-[10px] font-semibold uppercase text-accent shrink-0">
                                      Confirm
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <div ref={scrollEndRef} />
              </div>

              {chatError ? (
                <div role="alert" className="bg-rose-50 px-4 py-1.5 text-xs text-rose-700 border-t border-rose-200">
                  {chatError}
                  {needsLoginForHuman ? (
                    <Link
                      href={`/login?redirect=${encodeURIComponent(`/store/${store.slug}`)}`}
                      className="ml-1.5 inline-flex items-center rounded-md bg-ink px-2 py-1 text-[11px] font-semibold text-white hover:bg-ink-strong"
                    >
                      Sign in
                    </Link>
                  ) : null}
                </div>
              ) : null}

              {/* Message Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about sizing, stock, or order details..."
                  className="flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-ink"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-white transition-opacity disabled:opacity-40 cursor-pointer"
                  style={{ backgroundColor: accentColor }}
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
