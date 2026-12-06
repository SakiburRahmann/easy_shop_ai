'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MessageSquare,
  Send,
  ShoppingBag,
  UserCheck,
  X,
} from 'lucide-react';
import type { ChatConversationDTO, ChatMessageDTO, ProductDTO, StoreDTO } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import { isEmailExistsError, mapAuthError, validateSignInInput, validateSignUpInput } from '@/lib/auth-utils';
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
  accentColor = '#C2410C',
  isOpen,
  onClose,
  onAddToCart,
  demoMode = false,
}: StoreChatWidgetProps) {
  const { user, signIn, signUp } = useAuth();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const authInFlightRef = useRef(false);

  const [conversation, setConversation] = useState<ChatConversationDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [confirmedActions, setConfirmedActions] = useState<Record<string, boolean>>({});
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Owner directive 2026-12-06: the public store chat must not require
  // sign-up. Guests chat with the guest token the API client already sends;
  // signing in upgrades (adopts) the same conversation instead of gating it.
  const canChat = true;

  const loadChat = useCallback(async () => {
    if (!canChat) return;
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
      setMessages(data.messages);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not load store chat');
    } finally {
      setLoadingChat(false);
    }
  }, [canChat, demoMode, user, store.id, store.name, store.slug, personaName, products]);

  useEffect(() => {
    if (isOpen && canChat) {
      void loadChat();
    }
  }, [isOpen, canChat, loadChat]);

  useEffect(() => {
    if (!isOpen || !canChat || (demoMode && !user)) return;
    const timer = setInterval(() => {
      void fetchCustomerStoreChat(store.id)
        .then((d) => {
          setConversation(d.conversation);
          setMessages(d.messages);
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [isOpen, canChat, demoMode, user, store.id]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isOpen]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setAuthError(null);

    const validationError =
      authMode === 'signin'
        ? validateSignInInput(email, password)
        : validateSignUpInput({ email, password, fullName, minNameLength: 2 });
    if (validationError) {
      setAuthError(validationError);
      return;
    }

    authInFlightRef.current = true;
    setAuthLoading(true);
    try {
      const res =
        authMode === 'signin'
          ? await signIn(email, password)
          : await signUp(email, password, fullName);
      if (res.error) {
        setAuthError(mapAuthError(res.error));
      }
    } finally {
      authInFlightRef.current = false;
      setAuthLoading(false);
    }
  };

  const handleSend = async (opts?: { overrideText?: string; requestHuman?: boolean }) => {
    const content = (opts?.overrideText ?? draft).trim();
    if (!content || !canChat) return;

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
        ? `I've escalated your thread to the ${store.name} owner. They'll reply right here in live human mode.`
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
      if (isHuman) {
        setConversation((prev) => (prev ? { ...prev, mode: 'escalated' } : prev));
      }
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
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Message failed to send');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (msgId: string, actionIdx: number, action: SuggestedAction) => {
    const key = `${msgId}-${actionIdx}`;
    if (action.type === 'prepare_add_to_cart' && action.payload?.productId && onAddToCart) {
      const prod = products.find((p) => p.id === action.payload?.productId);
      if (prod) {
        await onAddToCart(prod);
        setConfirmedActions((prev) => ({ ...prev, [key]: true }));
        return;
      }
    }
    if (action.type === 'request_human_handoff') {
      await handleSend({ overrideText: 'Please connect me with a human store owner.', requestHuman: true });
      setConfirmedActions((prev) => ({ ...prev, [key]: true }));
      return;
    }
    if (action.type === 'view_product' && action.payload?.slug) {
      window.location.href = `/product/${String(action.payload.slug)}`;
    }
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <motion.aside
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-4 right-4 z-50 flex h-[560px] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white text-stone-900 shadow-2xl"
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

          {!canChat ? (
            /* Auth Gate (Strict per PRD 3.4) */
            <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-center">
              <div className="mx-auto w-full max-w-xs space-y-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-stone-900">Sign in to message {store.name}</h3>
                  <p className="mt-1 text-xs text-stone-600">
                    Storefront AI and owner handoff threads require an account so order help stays private.
                  </p>
                </div>

                <div className="flex rounded-lg border border-stone-200 p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => { setAuthMode('signin'); setAuthError(null); }}
                    className={`flex-1 rounded-md py-1.5 ${
                      authMode === 'signin' ? 'bg-stone-900 text-white' : 'text-stone-600'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthMode('signup'); setAuthError(null); }}
                    className={`flex-1 rounded-md py-1.5 ${
                      authMode === 'signup' ? 'bg-stone-900 text-white' : 'text-stone-600'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-3" noValidate>
                  {authMode === 'signup' ? (
                    <input
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full name"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                    />
                  ) : null}
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  />
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authMode === 'signup' ? 'Password (min 8 chars)' : 'Password'}
                      className="w-full rounded-lg border border-stone-300 pr-9 pl-3 py-2 text-sm outline-none focus:border-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-stone-400 hover:text-stone-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {authError ? (
                    <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700" role="alert">
                      <p>{authError}</p>
                      {authMode === 'signup' && isEmailExistsError(authError) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signin');
                            setAuthError(null);
                          }}
                          className="mt-1 font-semibold underline underline-offset-2"
                        >
                          Switch to Sign In →
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                  >
                    {authLoading
                      ? 'Authenticating...'
                      : authMode === 'signin'
                        ? 'Sign In & Open Chat'
                        : 'Create Account & Chat'}
                  </button>
                  {authMode === 'signin' ? (
                    <div className="text-center">
                      <a
                        href={`/login${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ''}`}
                        className="text-xs text-stone-500 underline underline-offset-2 hover:text-stone-900"
                      >
                        Forgot password?
                      </a>
                    </div>
                  ) : null}
                </form>
              </div>
            </div>
          ) : (
            <>
              {/* Human Handoff Action Strip */}
              <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-4 py-2 text-xs">
                <span className="text-stone-600">
                  {conversation?.mode === 'human'
                    ? 'Connected directly with the store owner.'
                    : conversation?.mode === 'escalated'
                      ? 'Waiting for store owner takeover.'
                      : 'Powered by Store AI'}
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
                    className="font-semibold text-stone-900 underline underline-offset-4 hover:opacity-75 cursor-pointer"
                  >
                    Talk to Human Owner
                  </button>
                ) : null}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-stone-50/50">
                {loadingChat ? (
                  <p className="text-xs text-stone-500 text-center py-6">Loading conversation...</p>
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
                      <span className="mb-1 text-[10px] font-medium uppercase tracking-wider text-stone-400">
                        {msg.senderRole === 'customer'
                          ? 'You'
                          : msg.senderRole === 'seller'
                            ? `${store.name} Owner`
                            : msg.senderRole === 'system'
                              ? 'Store System'
                              : personaName}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          isCustomer
                            ? 'bg-stone-900 text-white'
                            : msg.senderRole === 'seller'
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-950'
                              : 'border border-stone-200 bg-white text-stone-800 shadow-xs'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                        {suggestedActions.length > 0 ? (
                          <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2">
                            {suggestedActions.map((act, idx) => {
                              const confirmed = confirmedActions[`${msg.id}-${idx}`];
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={confirmed}
                                  onClick={() => handleConfirmAction(msg.id, idx, act)}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-60 cursor-pointer"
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
                                    <span className="text-[10px] font-semibold uppercase text-indigo-600 shrink-0">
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
                <div className="bg-rose-50 px-4 py-1.5 text-xs text-rose-700 border-t border-rose-200">
                  {chatError}
                </div>
              ) : null}

              {/* Message Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-center gap-2 border-t border-stone-200 bg-white p-3"
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about sizing, stock, or order details..."
                  className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-stone-900"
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
            </>
          )}
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
