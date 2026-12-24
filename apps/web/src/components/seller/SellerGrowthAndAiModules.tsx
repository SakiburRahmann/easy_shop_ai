'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  Monitor,
  Newspaper,
  Paintbrush,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BUSINESS_TAXONOMY,
  type ChatConversationDTO,
  type ChatMessageDTO,
  type PageBuilderAST,
  type ProductDTO,
  type StoreContentKind,
  type StoreDTO,
  type StoreWebsiteDTO,
} from '@easyshop/shared';
import {
  PLANNED_KIND_LABEL,
  buildSellerAiApplyPayload,
  pluralizePlannedChanges,
  type SellerAiPendingPlan,
} from './seller-ai-confirm-helpers';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';
import { buildTemplatePreviewPayload } from '@/lib/template-preview';
import {
  buildStorefrontShareLink,
  computeAnalyticsSummary,
  computeProductSharePct,
  computeSeoReadinessScore,
  countChatsByMode,
  computeChatDeflectionPct,
  filterAgencyTemplates,
  filterNotificationsByTab,
  filterSellerChats,
  filterSellerContents,
  ogPreviewSrc,
  buildHoursRowsUi,
  buildSocialLinksUi,
  buildBusinessInfoPayload,
  validateBusinessInfo,
  BUSINESS_INFO_PLATFORMS,
  type HoursRowUi,
  type ChatFilterMode,
  type ContentKindFilter,
  type NotificationFilterTab,
} from '@/lib/seller-growth-helpers';
import {
  buildSellerAssistantWelcome,
  computeAnalyticsBarPct,
  countUnreadNotifications,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  pickNextChatConversationId,
} from '@/lib/seller-studio-helpers';
import { SITE_ORIGIN, storeUrl } from '@/lib/site-config';
import {
  formatMoneyCents,
  sellerApi,
  uploadMediaAsset,
  type AnalyticsPayload,
  type DiscountDTO,
  type LoadMoreHandle,
  type SellerNotificationDTO,
  type StoreAIConfigDTO,
  type StoreContentDTO,
  type StorePostDTO,
} from '@/lib/studio-api';
import { LoadMoreButton } from '@/components/seller/LoadMoreButton';
import { slugifyStorePostTitle } from '@easyshop/shared';
import { AGENCY_TEMPLATES, instantiateTemplateAst, type AgencyTemplate } from '@/lib/templates';

const QUICK_SELLER_REPLIES = [
  'Checking inventory and dispatch status for you now.',
  'Orders ship within 1–2 business days with full tracking.',
  'We offer 30-day returns on unworn items in original packaging.',
] as const;

const SIDEKICK_QUICK_PROMPTS = [
  {
    label: '15% weekend promo',
    prompt: 'Create a 15% promo code WEEKEND15 for all store items',
  },
  {
    label: 'Refresh hero copy',
    prompt: 'Rewrite my hero headline and subheadline for a seasonal showcase',
  },
  {
    label: 'Shipping FAQ update',
    prompt: 'Draft a clear express shipping and 30-day return policy FAQ',
  },
] as const;

// ============================================================================
// 6. CHATS & LIVE HUMAN HANDOFF MODULE
// ============================================================================

export function ChatsModule({
  store,
  chats,
  demoMode,
  onChatsChange,
}: {
  store: StoreDTO;
  chats: Array<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>;
  demoMode: boolean;
  onChatsChange: (
    next: Array<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>
  ) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>(chats[0]?.conversation.id ?? null);
  const [modeFilter, setModeFilter] = useState<ChatFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const onChatsChangeRef = useRef(onChatsChange);
  onChatsChangeRef.current = onChatsChange;

  useEffect(() => {
    const ids = chatsRef.current.map((c) => c.conversation.id);
    setSelectedId((prev) => pickNextChatConversationId(prev, ids));
    setError(null);
  }, [store.id]);

  const modeCounts = useMemo(() => countChatsByMode(chats), [chats]);
  const filteredChats = useMemo(
    () => filterSellerChats(chats, modeFilter, searchQuery),
    [chats, modeFilter, searchQuery]
  );

  const activeThread =
    filteredChats.find((c) => c.conversation.id === selectedId) ??
    chats.find((c) => c.conversation.id === selectedId) ??
    filteredChats[0] ??
    chats[0] ??
    null;

  // Stable id for the effect below: using the `activeThread` object itself
  // would teardown/re-arm the 5s poll interval on every parent re-render.
  const activeConvId = activeThread?.conversation.id ?? null;
  useEffect(() => {
    if (demoMode || !activeConvId) return;
    const convId = activeConvId;
    let cancelled = false;
    const fetchLatest = () => {
      void sellerApi
        .getChatMessages(store.id, convId)
        .then((res) => {
          if (cancelled) return;
          onChatsChangeRef.current(
            chatsRef.current.map((c) => (c.conversation.id === convId ? res : c))
          );
        })
        .catch((err) => {
          if (
            !cancelled &&
            chatsRef.current.find((c) => c.conversation.id === convId)?.messages.length === 0
          ) {
            setError(err instanceof Error ? err.message : 'Unable to load messages for this conversation.');
          }
        });
    };
    fetchLatest();
    const timer = setInterval(fetchLatest, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [demoMode, activeConvId, store.id]);

  const handleModeChange = async (mode: 'takeover' | 'resume') => {
    if (!activeThread) return;
    const convId = activeThread.conversation.id;
    setBusy(true);
    setError(null);
    try {
      if (demoMode) {
        onChatsChange(
          chats.map((c) =>
            c.conversation.id === convId
              ? { ...c, conversation: { ...c.conversation, mode: mode === 'takeover' ? 'human' : 'ai' } }
              : c
          )
        );
      } else {
        const updatedConv =
          mode === 'takeover'
            ? await sellerApi.takeoverChat(store.id, convId)
            : await sellerApi.resumeChatAi(store.id, convId);
        onChatsChange(
          chats.map((c) =>
            c.conversation.id === convId ? { ...c, conversation: updatedConv } : c
          )
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch conversation mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    const convId = activeThread.conversation.id;
    const content = replyText.trim();
    setReplyText('');
    setBusy(true);
    setError(null);
    try {
      if (demoMode) {
        const msg: ChatMessageDTO = {
          id: `msg-${Date.now()}`,
          conversationId: convId,
          senderId: store.ownerId,
          senderRole: 'seller',
          content,
          metadata: {},
          createdAt: new Date().toISOString(),
        };
        onChatsChange(
          chats.map((c) =>
            c.conversation.id === convId
              ? {
                  conversation: { ...c.conversation, mode: 'human', unreadBySeller: 0 },
                  messages: [...c.messages, msg],
                }
              : c
          )
        );
      } else {
        const msg = await sellerApi.replyChat(store.id, convId, content);
        onChatsChange(
          chats.map((c) =>
            c.conversation.id === convId
              ? {
                  conversation: { ...c.conversation, mode: 'human', unreadBySeller: 0 },
                  messages: [...c.messages, msg],
                }
              : c
          )
        );
      }
    } catch (err) {
      setReplyText(content);
      setError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Chats &amp; Human Handoff
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Monitor Store AI conversations in real time, step into escalations, or return threads to AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200 bg-white p-1">
          {(
            [
              ['all', 'All'],
              ['escalated', 'Escalated'],
              ['human', 'Human'],
              ['ai', 'Store AI'],
            ] as const
          ).map(([mode, label]) => {
            const active = modeFilter === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setModeFilter(mode)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active ? 'bg-ink text-white' : 'text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-700'
                  }`}
                >
                  {modeCounts[mode]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shopper or message..."
              aria-label="Search conversations"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-500 outline-none focus:border-ink focus:bg-white"
            />
          </div>

          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-0.5">
            {filteredChats.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
                {chats.length === 0
                  ? 'No shopper conversations yet. Storefront chats appear here automatically.'
                  : 'No conversations match your filter.'}
              </div>
            ) : (
              filteredChats.map((thread) => {
                const active = activeThread?.conversation.id === thread.conversation.id;
                const isEsc = thread.conversation.mode === 'escalated';
                return (
                  <button
                    key={thread.conversation.id}
                    type="button"
                    onClick={() => setSelectedId(thread.conversation.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-ink bg-ink text-white shadow-sm'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold">
                        {thread.conversation.customerName || 'Shopper'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          isEsc
                            ? 'bg-amber-100 text-amber-900'
                            : thread.conversation.mode === 'human'
                              ? 'bg-emerald-100 text-emerald-900'
                              : active
                                ? 'bg-white/20 text-white'
                                : 'bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {thread.conversation.mode}
                      </span>
                    </div>
                    <p className={`mt-1 truncate text-[11px] ${active ? 'text-zinc-300' : 'text-zinc-500'}`}>
                      {thread.messages[thread.messages.length - 1]?.content ?? 'No messages yet'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-8 flex h-[540px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {activeThread ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-900">
                      {activeThread.conversation.customerName || 'Shopper Thread'}
                    </span>
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-600">
                      {activeThread.conversation.mode}
                    </span>
                  </div>
                  {activeThread.conversation.escalatedReason ? (
                    <div className="mt-0.5 text-xs font-medium text-amber-700">
                      Escalation: {activeThread.conversation.escalatedReason}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  {activeThread.conversation.mode !== 'human' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleModeChange('takeover')}
                      className="press inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-strong cursor-pointer"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Take Over Human Mode</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleModeChange('resume')}
                      className="press inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      <Bot className="h-3.5 w-3.5 text-accent" />
                      <span>Resume Store AI</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 p-4">
                <AnimatePresence initial={false}>
                  {activeThread.messages.map((m) => {
                    const isCustomer = m.senderRole === 'customer';
                    return (
                      <motion.div
                        key={m.id}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                        className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                      >
                        <span className="mb-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                          {m.senderRole === 'customer'
                            ? 'Customer'
                            : m.senderRole === 'seller'
                              ? 'You (Seller)'
                              : 'Store AI'}
                        </span>
                        <div
                          className={`max-w-[80%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                            isCustomer
                              ? 'border border-zinc-200 bg-white text-zinc-900'
                              : m.senderRole === 'seller'
                                ? 'bg-ink text-white'
                                : 'border border-accent-border bg-accent-soft text-zinc-900'
                          }`}
                        >
                          {m.content}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              <div className="border-t border-zinc-200 bg-white px-3 pt-2.5 pb-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SELLER_REPLIES.map((snippet) => (
                    <button
                      key={snippet}
                      type="button"
                      onClick={() => setReplyText(snippet)}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-600 hover:border-accent hover:text-accent cursor-pointer"
                    >
                      + {snippet.slice(0, 36)}…
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSendReply} className="flex items-center gap-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a direct seller reply (switches thread to Human mode)..."
                    className="flex-1 rounded-lg border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={busy || !replyText.trim()}
                    className="press inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-zinc-500">
              <MessageSquare className="h-6 w-6 text-zinc-300" />
              <span>Select a conversation to view transcript and intervene.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. GROWTH, SEO & OPENGRAPH PREVIEW MODULE
// ============================================================================

export function GrowthSeoModule({
  store,
  demoMode,
  onStoreUpdate,
}: {
  store: StoreDTO;
  demoMode: boolean;
  onStoreUpdate: (next: StoreDTO) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [seoTitle, setSeoTitle] = useState(store.seoTitle || store.name);
  const [seoDescription, setSeoDescription] = useState(store.seoDescription || store.tagline);
  const [ogImageUrl, setOgImageUrl] = useState(store.ogImageUrl || store.coverUrl || '');
  // Off-platform contact channels (owner directive 09:28Z slice). Empty input
  // clears the channel (null) — the storefront button disappears with it.
  const [whatsappPhone, setWhatsappPhone] = useState(store.whatsappPhone ?? '');
  const [messengerUsername, setMessengerUsername] = useState(store.messengerUsername ?? '');
  // Business info block (owner directive 09:28Z slice). Empty input clears
  // the field (null) — the footer block disappears with it. Hours are edited
  // as the full 7-day week; a day toggled closed carries no times.
  const [addressText, setAddressText] = useState(store.addressText ?? '');
  // Map pin inputs (migration 2024): raw strings; empty = unset. The embed
  // renders only when BOTH are set — validated in validateBusinessInfo.
  const [addressLat, setAddressLat] = useState(
    store.addressLat === null || store.addressLat === undefined ? '' : String(store.addressLat)
  );
  const [addressLng, setAddressLng] = useState(
    store.addressLng === null || store.addressLng === undefined ? '' : String(store.addressLng)
  );
  const [businessPhone, setBusinessPhone] = useState(store.phone ?? '');
  const [hoursRows, setHoursRows] = useState<HoursRowUi[]>(() => buildHoursRowsUi(store.openingHours));
  const [socialLinks, setSocialLinks] = useState<Record<string, string>>(() => buildSocialLinksUi(store.socialLinks));
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSeoTitle(store.seoTitle || store.name);
    setSeoDescription(store.seoDescription || store.tagline);
    setOgImageUrl(store.ogImageUrl || store.coverUrl || '');
    setWhatsappPhone(store.whatsappPhone ?? '');
    setMessengerUsername(store.messengerUsername ?? '');
    setAddressText(store.addressText ?? '');
    setAddressLat(store.addressLat === null || store.addressLat === undefined ? '' : String(store.addressLat));
    setAddressLng(store.addressLng === null || store.addressLng === undefined ? '' : String(store.addressLng));
    setBusinessPhone(store.phone ?? '');
    setHoursRows(buildHoursRowsUi(store.openingHours));
    setSocialLinks(buildSocialLinksUi(store.socialLinks));
    setError(null);
    setSaved(false);
  }, [
    store.id,
    store.seoTitle,
    store.name,
    store.seoDescription,
    store.tagline,
    store.ogImageUrl,
    store.coverUrl,
    store.whatsappPhone,
    store.messengerUsername,
    store.addressText,
    store.addressLat,
    store.addressLng,
    store.phone,
    store.openingHours,
    store.socialLinks,
  ]);

  const shareUrl =
    typeof window !== 'undefined'
      ? buildStorefrontShareLink(window.location.origin, store.slug)
      : storeUrl(store.slug);

  const seoReadiness = useMemo(
    () =>
      computeSeoReadinessScore({
        seoTitle,
        seoDescription,
        ogImageUrl,
        storeSlug: store.slug,
      }),
    [seoTitle, seoDescription, ogImageUrl, store.slug]
  );

  // The seller types this value, so the social-share preview below must never
  // hand the typed string to a DOM sink. Two-stage design:
  // 1. ogPreviewSrc (ARCH-02 canonical image gate) decides WHETHER anything is
  //    previewable at all — unsafe scheme/control-char/protocol-relative forms
  //    stop here and the preview shows its empty state; nothing is fetched.
  // 2. The gate-passing URL is fetched and rendered from the response's blob
  //    object URL, so the <img src> attribute only ever receives a
  //    browser-internal blob:origin/... string — the raw input (or any
  //    javascript:/data: variant of it) cannot reach the attribute, which is
  //    what closes CodeQL js/xss-through-dom alert #2 for real rather than by
  //    a taint-model accident (a validated-but-still-tainted string stays
  //    flagged). Failed fetches (blocked mixed content, 404, non-image MIME)
  //    simply keep the empty state.
  const ogPreview = ogPreviewSrc(ogImageUrl);
  const [ogPreviewBlobUrl, setOgPreviewBlobUrl] = useState('');

  useEffect(() => {
    if (!ogPreview) {
      setOgPreviewBlobUrl('');
      return;
    }
    let cancelled = false;
    let objectUrl = '';
    void (async () => {
      try {
        const res = await fetch(ogPreview);
        if (!res.ok) throw new Error(`preview fetch ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setOgPreviewBlobUrl(objectUrl);
      } catch {
        if (!cancelled) setOgPreviewBlobUrl('');
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ogPreview]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Client-side mirror of UpdateStoreSchema's strict formats: the values are
    // handed to wa.me / m.me deep links, so malformed input stops HERE rather
    // than at a 400 from the API. Empty = clear (null).
    const phone = whatsappPhone.trim();
    const username = messengerUsername.trim();
    if (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) {
      setError('WhatsApp number must be E.164: leading +, country code, 7-15 digits (e.g. +8801712345678).');
      setSaving(false);
      return;
    }
    if (username && !/^[A-Za-z0-9.-]{5,50}$/.test(username)) {
      setError('Messenger username must be 5-50 letters, digits, dots or hyphens.');
      setSaving(false);
      return;
    }
    // Business info mirror of UpdateStoreSchema (same client-side discipline
    // as the channels above): malformed input stops here, empty clears. The
    // payload builder trims; the validator reports the first violation.
    const businessInfo = buildBusinessInfoPayload({ addressText, phone: businessPhone, hoursRows, socialLinks, addressLat, addressLng });
    const bizError = validateBusinessInfo({ addressText, phone: businessPhone, hoursRows, socialLinks, addressLat, addressLng });
    if (bizError) {
      setError(bizError);
      setSaving(false);
      return;
    }
    setSaving(true);
    try {
      if (!demoMode) {
        const updated = await sellerApi.updateStore(store.id, {
          seoTitle,
          seoDescription,
          ogImageUrl: ogImageUrl || undefined,
          whatsappPhone: phone || null,
          messengerUsername: username || null,
          addressText: businessInfo.addressText,
          phone: businessInfo.phone,
          openingHours: businessInfo.openingHours,
          socialLinks: businessInfo.socialLinks,
          addressLat: businessInfo.addressLat,
          addressLng: businessInfo.addressLng,
        });
        onStoreUpdate(updated);
      } else {
        onStoreUpdate({
          ...store,
          seoTitle,
          seoDescription,
          ogImageUrl,
          whatsappPhone: phone || null,
          messengerUsername: username || null,
          addressText: businessInfo.addressText,
          phone: businessInfo.phone,
          openingHours: businessInfo.openingHours,
          socialLinks: businessInfo.socialLinks,
          addressLat: businessInfo.addressLat,
          addressLng: businessInfo.addressLng,
        });
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save store settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Growth, SEO &amp; Social Share Card
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Optimize how your storefront ranks on search engines and previews across messages and social feeds.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-2.5">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              SEO Readiness
            </div>
            <div className="text-sm font-semibold text-zinc-900 tabular-nums">
              {seoReadiness.score}/100 · <span className="text-accent">{seoReadiness.grade}</span>
            </div>
          </div>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-100">
            <motion.div
              className="h-full rounded-full bg-accent"
              initial={false}
              animate={{ width: `${seoReadiness.score}%` }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: 'easeOut' }}
            />
          </div>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 space-y-4 rounded-xl border border-zinc-200 bg-white p-6"
        >
          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
            <span className="truncate font-mono text-xs text-zinc-700">{shareUrl}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="press inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <label className="block space-y-1 text-xs font-medium text-zinc-800">
            <div className="flex items-center justify-between">
              <span>SEO Meta Title</span>
              <span className="text-[11px] text-zinc-500 tabular-nums">{seoTitle.trim().length} / 65</span>
            </div>
            <input
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium text-zinc-800">
            <div className="flex items-center justify-between">
              <span>SEO Meta Description</span>
              <span className="text-[11px] text-zinc-500 tabular-nums">{seoDescription.trim().length} / 160</span>
            </div>
            <textarea
              rows={3}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium text-zinc-800">
            <span>OpenGraph Share Image URL</span>
            <input
              value={ogImageUrl}
              onChange={(e) => setOgImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
            />
          </label>

          {/* Off-platform contact channels (owner directive 09:28Z slice): the
              storefront renders a WhatsApp / Messenger float button only for a
              channel configured here. Empty field = channel off (clears). */}
          <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Off-platform Contact Channels
            </div>
            <label className="block space-y-1 text-xs font-medium text-zinc-800">
              <span>WhatsApp number (international format)</span>
              <input
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                placeholder="+8801712345678"
                inputMode="tel"
                className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-zinc-800">
              <span>Messenger username</span>
              <input
                value={messengerUsername}
                onChange={(e) => setMessengerUsername(e.target.value)}
                placeholder="aroma.craft"
                inputMode="text"
                className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
              />
            </label>
            <p className="text-[11px] text-zinc-500">
              Buyers get a chat button that opens WhatsApp or Messenger with a
              greeting naming your store. Leave a field empty to hide that
              button — buttons only appear for channels you actually use.
            </p>
          </div>

          {/* Business info block (owner directive 09:28Z slice): the storefront
              footer carries your address, phone, weekly hours and social
              profiles — each section appears only when you fill it in here. */}
          <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Business Info
            </div>
            <label className="block space-y-1 text-xs font-medium text-zinc-800">
              <span>Business address</span>
              <input
                value={addressText}
                onChange={(e) => setAddressText(e.target.value)}
                placeholder="House 12, Road 5, Dhanmondi, Dhaka 1205"
                maxLength={280}
                className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-xs font-medium text-zinc-800">
                <span>Map latitude</span>
                <input
                  value={addressLat}
                  onChange={(e) => setAddressLat(e.target.value)}
                  placeholder="23.810332"
                  inputMode="decimal"
                  className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-zinc-800">
                <span>Map longitude</span>
                <input
                  value={addressLng}
                  onChange={(e) => setAddressLng(e.target.value)}
                  placeholder="90.412518"
                  inputMode="decimal"
                  className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
                />
              </label>
            </div>
            <p className="text-[11px] text-zinc-500">
              Optional pin: set BOTH coordinates and the storefront footer
              shows a real map (OpenStreetMap) with your pin — right-click the
              spot in Google Maps and copy the two numbers. Coordinates also
              feed search engines via your store's structured data.
            </p>
            <label className="block space-y-1 text-xs font-medium text-zinc-800">
              <span>Public phone (international format)</span>
              <input
                value={businessPhone}
                onChange={(e) => setBusinessPhone(e.target.value)}
                placeholder="+8801712345678"
                inputMode="tel"
                className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
              />
            </label>
            <div className="space-y-1">
              <span className="text-xs font-medium text-zinc-800">Opening hours</span>
              <div className="overflow-hidden rounded-lg border border-zinc-200">
                {hoursRows.map((row, idx) => (
                  <div
                    key={row.day}
                    className={`flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-xs ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-zinc-50'
                    } ${idx > 0 ? 'border-t border-zinc-100' : ''}`}
                  >
                    <label className="flex w-28 items-center gap-1.5 font-medium text-zinc-800">
                      <input
                        type="checkbox"
                        checked={!row.closed}
                        onChange={(e) => {
                          const next = [...hoursRows];
                          next[idx] = { ...row, closed: !e.target.checked, open: e.target.checked ? row.open || '09:00' : '', close: e.target.checked ? row.close || '17:00' : '' };
                          setHoursRows(next);
                        }}
                        className="h-3.5 w-3.5 accent-zinc-900"
                      />
                      {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][row.day]}
                    </label>
                    {row.closed ? (
                      <span className="text-zinc-400">Closed</span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-zinc-600">
                        <input
                          value={row.open}
                          onChange={(e) => {
                            const next = [...hoursRows];
                            next[idx] = { ...row, open: e.target.value };
                            setHoursRows(next);
                          }}
                          placeholder="09:00"
                          inputMode="numeric"
                          aria-label={`${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][row.day]} opening time`}
                          className="w-16 rounded border border-zinc-300 px-1.5 py-1 text-xs text-zinc-900 outline-none focus:border-ink"
                        />
                        <span aria-hidden="true">–</span>
                        <input
                          value={row.close}
                          onChange={(e) => {
                            const next = [...hoursRows];
                            next[idx] = { ...row, close: e.target.value };
                            setHoursRows(next);
                          }}
                          placeholder="17:00"
                          inputMode="numeric"
                          aria-label={`${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][row.day]} closing time`}
                          className="w-16 rounded border border-zinc-300 px-1.5 py-1 text-xs text-zinc-900 outline-none focus:border-ink"
                        />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium text-zinc-800">Social profiles</span>
              {BUSINESS_INFO_PLATFORMS.map(({ platform, label, placeholder }) => (
                <label key={platform} className="flex items-center gap-2 text-xs font-medium text-zinc-800">
                  <span className="w-20 shrink-0">{label}</span>
                  <input
                    value={socialLinks[platform] ?? ''}
                    onChange={(e) => setSocialLinks({ ...socialLinks, [platform]: e.target.value })}
                    placeholder={placeholder}
                    inputMode="url"
                    className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-ink"
                  />
                </label>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500">
              Your store footer shows an address with an open-in-maps link, the
              phone number, the weekly hours and your social profiles. A
              section appears only once you fill it in — empty fields render
              nothing, the platform never invents business info for you.
            </p>
          </div>

          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            {seoReadiness.checks.map((chk) => (
              <div
                key={chk.id}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  chk.passed ? 'border-emerald-200 bg-emerald-50/50' : 'border-zinc-200 bg-zinc-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-medium text-zinc-900">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${chk.passed ? 'text-emerald-600' : 'text-zinc-300'}`}
                  />
                  <span>{chk.label}</span>
                </div>
                <p className="mt-0.5 pl-5 text-[11px] text-zinc-500">{chk.hint}</p>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            {saved ? <span className="text-xs font-medium text-emerald-700">Store settings saved</span> : null}
            <button
              type="submit"
              disabled={saving}
              className="press rounded-lg bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Store Settings'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Google Search Snippet Preview
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <Globe className="h-3.5 w-3.5 text-accent" />
                <span className="truncate">{SITE_ORIGIN}/store/{store.slug}</span>
              </div>
              <div className="text-sm font-semibold text-accent line-clamp-1">
                {seoTitle || store.name}
              </div>
              <p className="text-xs leading-relaxed text-zinc-600 line-clamp-2">
                {seoDescription || store.tagline}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Live Social Share Preview
            </div>
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs">
              <div className="aspect-[1.91/1] bg-zinc-100 overflow-hidden">
                {ogPreviewBlobUrl ? (
                  <img
                    src={ogPreviewBlobUrl}
                    alt={seoTitle}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                    Add an OpenGraph image URL to preview
                  </div>
                )}
              </div>
              <div className="p-4 space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                  {SITE_ORIGIN.replace(/^https?:\/\//, '')}/store/{store.slug}
                </div>
                <div className="font-semibold text-sm text-zinc-900 line-clamp-1">{seoTitle}</div>
                <div className="text-xs text-zinc-600 line-clamp-2">{seoDescription}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. CONTENTS & MEDIA ASSETS MODULE
// ============================================================================

export function ContentsModule({
  store,
  contents,
  demoMode,
  onContentsChange,
}: {
  store: StoreDTO;
  contents: StoreContentDTO[];
  demoMode: boolean;
  onContentsChange: (next: StoreContentDTO[]) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [kind, setKind] = useState<StoreContentKind>('announcement');
  const [kindFilter, setKindFilter] = useState<ContentKindFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filteredContents = useMemo(
    () => filterSellerContents(contents, kindFilter, searchQuery),
    [contents, kindFilter, searchQuery]
  );

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (demoMode) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setMediaUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    try {
      const url = await uploadMediaAsset('store-assets', store.id, file);
      setMediaUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload asset.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    setBusy(true);
    try {
      if (demoMode) {
        onContentsChange([
          {
            id: `cnt-${Date.now()}`,
            storeId: store.id,
            kind,
            slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            title: title.trim(),
            body: body.trim(),
            mediaUrl: mediaUrl.trim() || null,
            mimeType: null,
            isPublished: true,
            createdAt: new Date().toISOString(),
          },
          ...contents,
        ]);
      } else {
        const created = await sellerApi.createContent(store.id, {
          kind,
          title: title.trim(),
          body: body.trim(),
          mediaUrl: mediaUrl.trim() || undefined,
          isPublished: true,
        });
        onContentsChange([created, ...contents]);
      }
      setTitle('');
      setBody('');
      setMediaUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create content entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Contents, Policies &amp; Media Library
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Publish announcement banners, shipping &amp; return policies, custom editorial pages, and brand assets.
          </p>
        </div>
        <span className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 tabular-nums">
          {contents.length} {contents.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            aria-label="Content type"
            value={kind}
            onChange={(e) => setKind(e.target.value as StoreContentDTO['kind'])}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
          >
            <option value="announcement">Announcement Banner</option>
            <option value="policy">Store Policy</option>
            <option value="page">Custom Page Entry</option>
            <option value="media">Media Asset</option>
          </select>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Entry Title (e.g. Free Express Shipping Over $150)"
            className="sm:col-span-2 rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
          />
        </div>
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Body text or policy details..."
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-1 items-center gap-2">
            <input
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="Optional Media URL"
              className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-ink"
            />
            <label className="press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Asset</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleUpload(e.target.files?.[0])}
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="press rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Adding...' : 'Add Content'}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['announcement', 'Announcements'],
              ['policy', 'Policies'],
              ['page', 'Pages'],
              ['media', 'Media'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setKindFilter(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                kindFilter === val
                  ? 'bg-ink text-white'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter entries..."
            aria-label="Filter content entries"
            className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 outline-none focus:border-ink"
          />
        </div>
      </div>

      <div className="grid gap-3">
        {filteredContents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-xs text-zinc-500">
            <FileText className="mx-auto mb-2 h-5 w-5 text-zinc-300" />
            No content entries match this filter yet.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {filteredContents.map((item) => (
              <motion.div
                key={item.id}
                layout={!prefersReducedMotion}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.mediaUrl ? (
                    <img
                      src={item.mediaUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-12 w-16 shrink-0 rounded-lg border border-zinc-200 object-cover"
                    />
                  ) : null}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-accent">
                        {item.kind}
                      </span>
                      <span className="font-semibold text-sm text-zinc-900">{item.title}</span>
                    </div>
                    <p className="text-xs text-zinc-600">{item.body}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete content ${item.title}`}
                  disabled={busy}
                  onClick={async () => {
                    setError(null);
                    setBusy(true);
                    try {
                      if (!demoMode) await sellerApi.deleteContent(store.id, item.id);
                      onContentsChange(contents.filter((c) => c.id !== item.id));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Unable to delete content entry.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="text-zinc-500 hover:text-red-600 disabled:opacity-40 cursor-pointer shrink-0 p-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 9. ANALYTICS & LIVE VIEW MODULE
// ============================================================================

export function AnalyticsModule({
  store,
  analytics,
}: {
  store: StoreDTO;
  analytics: AnalyticsPayload;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [windowPoints, setWindowPoints] = useState<7 | 30>(30);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const summary = useMemo(
    () => computeAnalyticsSummary(analytics, windowPoints),
    [analytics, windowPoints]
  );

  const visibleSeries = summary.visibleSeries;
  const maxDayRev = Math.max(1, ...visibleSeries.map((d) => d.revenueCents));
  const activePoint =
    hoveredIdx !== null && visibleSeries[hoveredIdx]
      ? visibleSeries[hoveredIdx]
      : summary.peakPoint;

  const totalTopRevenue = analytics.topProducts.reduce(
    (sum, p) => sum + Math.max(0, p.revenueCents),
    0
  );

  const funnelSteps = [
    { label: 'Page Views', val: analytics.funnel.pageViews },
    { label: 'Product Views', val: analytics.funnel.productViews },
    { label: 'Add to Cart', val: analytics.funnel.addToCarts },
    { label: 'Checkout Starts', val: analytics.funnel.checkoutStarts },
    { label: 'Orders Completed', val: analytics.funnel.ordersCompleted },
  ];
  const funnelMax = Math.max(
    1,
    Number(analytics.funnel.pageViews ?? 0),
    Number(analytics.funnel.productViews ?? 0),
    Number(analytics.funnel.ordersCompleted ?? 0)
  );
  const deflectionPct = computeChatDeflectionPct(analytics.chatMetrics);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Analytics &amp; Live View
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Real-time shopper pulse, revenue velocity, funnel conversion, and top merchandise.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
            {(
              [
                [7, '7D'],
                [30, 'Full Window'],
              ] as const
            ).map(([pts, label]) => (
              <button
                key={pts}
                type="button"
                onClick={() => setWindowPoints(pts)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  windowPoints === pts ? 'bg-ink text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
            <Activity className="h-3.5 w-3.5 text-emerald-600" />
            <span className="tabular-nums">{analytics.liveVisitorsCount} Active Visitors</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>30-Day Revenue</span>
            <TrendingUp className="h-3.5 w-3.5 text-accent" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-zinc-900 tabular-nums">
            {formatMoneyCents(analytics.revenueCents30d, store.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Orders Completed</span>
            <BarChart3 className="h-3.5 w-3.5 text-zinc-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-zinc-900 tabular-nums">
            {analytics.ordersCount30d}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Conversion Rate</span>
            <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
              Funnel
            </span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-zinc-900 tabular-nums">
            {analytics.conversionRatePct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Avg. Order Value</span>
            <span className="text-[10px] font-medium text-zinc-500">30d</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-zinc-900 tabular-nums">
            {formatMoneyCents(summary.averageOrderValueCents, store.currency)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Daily Revenue Trend</h3>
              <p className="text-[11px] text-zinc-500">
                Hover any bar to inspect daily orders &amp; gross velocity
              </p>
            </div>
            {activePoint ? (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-700 tabular-nums">
                <span className="font-semibold text-zinc-900">{activePoint.date}:</span>{' '}
                {formatMoneyCents(activePoint.revenueCents, store.currency)} ({activePoint.orders}{' '}
                {activePoint.orders === 1 ? 'order' : 'orders'})
              </div>
            ) : null}
          </div>

          {visibleSeries.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50 text-xs text-zinc-500">
              No daily order activity recorded in this window yet.
            </div>
          ) : (
            <div className="flex h-52 items-stretch gap-2 pt-3">
              {visibleSeries.map((pt, idx) => {
                const pct = computeAnalyticsBarPct(pt.revenueCents, maxDayRev);
                const isHovered = hoveredIdx === idx;
                return (
                  <div
                    key={pt.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="flex h-full flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="text-[10px] font-medium text-zinc-500 tabular-nums">
                      {formatMoneyCents(pt.revenueCents, store.currency).replace('.00', '')}
                    </div>
                    <div className="flex w-full flex-1 items-end">
                      <motion.div
                        data-testid="analytics-revenue-bar"
                        initial={prefersReducedMotion ? false : { scaleY: 0.15, opacity: 0.5 }}
                        animate={{ scaleY: 1, opacity: 1 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.35,
                          delay: prefersReducedMotion ? 0 : Math.min(idx, 10) * 0.03,
                          ease: 'easeOut',
                        }}
                        style={{ height: `${pct}%`, transformOrigin: 'bottom' }}
                        className={`w-full rounded-t-md transition-colors ${
                          pt.revenueCents > 0
                            ? isHovered
                              ? 'bg-accent'
                              : 'bg-ink'
                            : 'bg-zinc-200'
                        }`}
                        title={`${pt.date}: ${pt.orders} orders (${formatMoneyCents(pt.revenueCents, store.currency)})`}
                      />
                    </div>
                    <div className="text-[10px] text-zinc-500">{pt.date}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900">Conversion Funnel</h3>
            <span className="text-[11px] text-zinc-500">Session to order</span>
          </div>
          {funnelSteps.map(({ label, val }, idx) => {
            const width =
              val <= 0 ? 0 : Math.min(100, Math.max(6, Math.round((val / funnelMax) * 100)));
            const pctOfTop =
              funnelMax > 0 && val > 0 ? `${Math.round((val / funnelMax) * 100)}%` : '0%';
            return (
              <div key={label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-600">{label}</span>
                  <span className="font-semibold text-zinc-900 tabular-nums">
                    {val.toLocaleString()}{' '}
                    <span className="text-[10px] font-normal text-zinc-500">({pctOfTop})</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                  <motion.div
                    initial={prefersReducedMotion ? false : { width: 0 }}
                    animate={{ width: `${width}%` }}
                    transition={{
                      duration: prefersReducedMotion ? 0 : 0.4,
                      delay: prefersReducedMotion ? 0 : idx * 0.05,
                    }}
                    className={`h-2 rounded-full ${idx === funnelSteps.length - 1 ? 'bg-accent' : 'bg-ink'}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chat / AI deflection (audit F7 — the API already returns chatMetrics) */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">Support &amp; AI Deflection</h3>
            <p className="text-[11px] text-zinc-500">Store-chat conversations in the current window, split by who handled them</p>
          </div>
          <span className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-semibold text-zinc-700 tabular-nums">
            {deflectionPct}% AI-deflected
          </span>
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-zinc-100 bg-zinc-50/60 px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Conversations</div>
            <div className="mt-1 text-xl font-semibold text-zinc-900 tabular-nums">{analytics.chatMetrics.totalConversations}</div>
          </div>
          <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-emerald-700">Handled by AI</div>
            <div className="mt-1 text-xl font-semibold text-emerald-900 tabular-nums">{analytics.chatMetrics.aiHandled}</div>
          </div>
          <div className="rounded-lg border border-amber-100 bg-amber-50/60 px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-amber-700">Human or escalated</div>
            <div className="mt-1 text-xl font-semibold text-amber-900 tabular-nums">{analytics.chatMetrics.humanOrEscalated}</div>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-100" role="img" aria-label={`AI deflection: ${deflectionPct}% of conversations handled by AI`}>
          <div
            className="h-full rounded-full bg-emerald-500"
            style={{ width: `${deflectionPct}%` }}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
          <span className="text-sm font-semibold text-zinc-900">Top Products</span>
          <span className="text-xs text-zinc-500 tabular-nums">
            {analytics.topProducts.length} ranked
          </span>
        </div>
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead className="border-b border-zinc-100 bg-zinc-50 text-zinc-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">Product</th>
              <th className="px-5 py-2.5 font-medium">Units Sold</th>
              <th className="px-5 py-2.5 font-medium">Share</th>
              <th className="px-5 py-2.5 font-medium text-right">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {analytics.topProducts.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-6 text-center text-zinc-500">
                  No completed product sales in this window yet.
                </td>
              </tr>
            ) : (
              analytics.topProducts.map((tp) => {
                const share = computeProductSharePct(tp.revenueCents, totalTopRevenue);
                return (
                  <tr key={tp.productId} className="hover:bg-zinc-50/70">
                    <td className="px-5 py-3 font-medium text-zinc-900">{tp.title}</td>
                    <td className="px-5 py-3 tabular-nums text-zinc-700">{tp.unitsSold}</td>
                    <td className="px-5 py-3 w-40">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                        </div>
                        <span className="text-[11px] text-zinc-500 tabular-nums">{share}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-zinc-900 tabular-nums">
                      {formatMoneyCents(tp.revenueCents, store.currency)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 10. NOTIFICATIONS MODULE
// ============================================================================

export function NotificationsModule({
  notifications,
  demoMode,
  onNotificationsChange,
}: {
  notifications: SellerNotificationDTO[];
  demoMode: boolean;
  onNotificationsChange: (next: SellerNotificationDTO[]) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [filterTab, setFilterTab] = useState<NotificationFilterTab>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unreadCount = countUnreadNotifications(notifications);
  const visibleNotifications = useMemo(
    () => filterNotificationsByTab(notifications, filterTab),
    [notifications, filterTab]
  );

  const handleMarkRead = async (id: string) => {
    setError(null);
    setBusy(true);
    try {
      if (!demoMode) await sellerApi.markNotificationRead(id);
      onNotificationsChange(markNotificationReadInList(notifications, id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark notification as read.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setError(null);
    setBusy(true);
    try {
      if (!demoMode) await sellerApi.markAllNotificationsRead();
      onNotificationsChange(markAllNotificationsReadInList(notifications));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark all notifications as read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Notifications
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Escalation alerts, new orders, return requests, and storefront contact leads.
          </p>
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleMarkAllRead()}
            className="press rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
          >
            Mark all read ({unreadCount})
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', 'All'],
            ['unread', `Unread (${unreadCount})`],
            ['escalations', 'AI Escalations'],
            ['commerce', 'Orders & Leads'],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilterTab(tab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              filterTab === tab
                ? 'bg-ink text-white'
                : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <div className="space-y-2.5">
        {visibleNotifications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
            <Bell className="mx-auto mb-2 h-5 w-5 text-zinc-300" />
            All caught up — zero notifications in this view.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {visibleNotifications.map((n) => (
              <motion.div
                key={n.id}
                layout={!prefersReducedMotion}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                className={`flex items-start justify-between gap-4 rounded-xl border p-4 transition-colors ${
                  n.isRead ? 'border-zinc-200 bg-white' : 'border-accent-border bg-accent-soft/45'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-zinc-900">{n.title}</span>
                    {!n.isRead ? (
                      <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        New
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-zinc-600">{n.body}</p>
                  <p className="text-[11px] text-zinc-500">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                {!n.isRead ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMarkRead(n.id)}
                    className="press shrink-0 rounded-lg border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
                  >
                    Mark Read
                  </button>
                ) : null}
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 11. AGENTIC WORKSPACE (SELLER SIDEKICK AI + STORE AI CONFIG)
// ============================================================================

export function AgenticAiModule({
  store,
  aiConfig,
  demoMode,
  onAiConfigChange,
  onAstUpdatedFromAi,
  onProductCreatedFromAi,
  onProductUpdatedFromAi,
  onDiscountCreatedFromAi,
}: {
  store: StoreDTO;
  aiConfig: StoreAIConfigDTO;
  demoMode: boolean;
  onAiConfigChange: (next: StoreAIConfigDTO) => void;
  onAstUpdatedFromAi?: (nextAst: PageBuilderAST) => void;
  onProductCreatedFromAi?: (prod: ProductDTO) => void;
  onProductUpdatedFromAi?: (prod: ProductDTO) => void;
  onDiscountCreatedFromAi?: (disc: DiscountDTO) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [config, setConfig] = useState<StoreAIConfigDTO>(aiConfig);
  const [savedConfig, setSavedConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [aiMessages, setAiMessages] = useState<
    Array<{ role: 'user' | 'assistant'; content: string; changes?: string[] }>
  >([
    {
      role: 'assistant',
      content: buildSellerAssistantWelcome(store.name),
    },
  ]);
  const [prompt, setPrompt] = useState('');
  const [runningAi, setRunningAi] = useState(false);
  // AI-06 slice 2 (charter: state-changing AI tools require explicit user
  // confirmation): the seller-side assistant dry-runs first and holds the
  // returned plan here until the seller reviews and confirms it, mirroring
  // the mobile SellerAIConfirmSheet flow. Cancel discards — no hidden state.
  const [pendingPlan, setPendingPlan] = useState<SellerAiPendingPlan | null>(null);
  const [applyingPlan, setApplyingPlan] = useState(false);

  useEffect(() => {
    setConfig(aiConfig);
    setConfigError(null);
    setSavedConfig(false);
  }, [store.id, aiConfig]);

  useEffect(() => {
    setAiMessages([
      {
        role: 'assistant',
        content: buildSellerAssistantWelcome(store.name),
      },
    ]);
  }, [store.id, store.name]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setSavingConfig(true);
    try {
      if (!demoMode) {
        const updated = await sellerApi.updateAiConfig(store.id, config);
        setConfig(updated);
        onAiConfigChange(updated);
      } else {
        onAiConfigChange(config);
      }
      setSavedConfig(true);
      setTimeout(() => setSavedConfig(false), 2200);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Unable to save Store AI rules.');
    } finally {
      setSavingConfig(false);
    }
  };

  const submitPrompt = async (rawText: string) => {
    const text = rawText.trim();
    // pendingPlan guard: Enter-key implicit submission bypasses a disabled
    // submit button in Chrome, and a second dry-run would silently overwrite
    // an unreviewed plan — the gate's whole point is that nothing replaces
    // what the seller has not reviewed. Belt-and-braces beyond the disabled
    // props on the button and quick prompts.
    if (!text || runningAi || pendingPlan) return;
    setPrompt('');
    setAiMessages((prev) => [...prev, { role: 'user', content: text }]);
    setRunningAi(true);
    try {
      if (demoMode) {
        setAiMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `Applied your requested update for ${store.name} in studio draft mode.`,
            changes: ['Draft website & campaign settings updated'],
          },
        ]);
      } else {
        // AI-06 slice 2: dry-run first — mutations are only PLANNED here,
        // never applied. If the assistant proposes changes, the plan is held
        // for explicit review above the input; pure Q&A skips the gate.
        const history = aiMessages.map((m) => ({ role: m.role, content: m.content }));
        const res = await sellerApi.runSellerAi(store.id, {
          message: text,
          applyMutations: false,
          history,
        });
        if (res.plannedMutations && res.plannedMutations.length > 0) {
          setPendingPlan({ message: text, planned: res.plannedMutations, history });
        }
        setAiMessages((prev) => [
          ...prev,
          { role: 'assistant', content: res.reply },
        ]);
      }
    } catch (err) {
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Seller AI encountered an error.',
        },
      ]);
    } finally {
      setRunningAi(false);
    }
  };

  // Apply step of the confirm gate: re-sends the EXACT reviewed message and
  // history with applyMutations:true (buildSellerAiApplyPayload), then syncs
  // the studio bundle with whatever actually applied. On failure the plan is
  // KEPT for retry — the seller never loses their reviewed batch.
  const confirmApplySellerAi = async () => {
    if (!pendingPlan || applyingPlan) return;
    setApplyingPlan(true);
    try {
      const res = await sellerApi.runSellerAi(store.id, buildSellerAiApplyPayload(pendingPlan));
      if (res.updatedDraftAst) {
        onAstUpdatedFromAi?.(res.updatedDraftAst as PageBuilderAST);
      }
      for (const change of res.appliedChanges ?? []) {
        if (change.kind === 'product_created' && change.data) {
          onProductCreatedFromAi?.(change.data as unknown as ProductDTO);
        } else if (change.kind === 'product_updated' && change.data) {
          onProductUpdatedFromAi?.(change.data as unknown as ProductDTO);
        } else if (change.kind === 'discount_created' && change.data) {
          onDiscountCreatedFromAi?.(change.data as unknown as DiscountDTO);
        }
      }
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          changes: res.appliedChanges.map((c) => c.summary),
        },
      ]);
      setPendingPlan(null);
    } catch (err) {
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error
            ? `${err.message} — the plan is kept below; retry when ready.`
            : 'Seller AI could not apply the plan — it is kept below; retry when ready.',
        },
      ]);
    } finally {
      setApplyingPlan(false);
    }
  };

  const cancelPendingSellerAi = () => {
    setPendingPlan(null);
    setAiMessages((prev) => [
      ...prev,
      { role: 'assistant', content: 'Cancelled — no changes applied.' },
    ]);
  };

  const handleRunSellerAi = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt(prompt);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-ink px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Store Sidekick &amp; Concierge</span>
          </div>
          <h2 className="font-display text-2xl font-semibold tracking-tight">
            Automate storefront edits, promotions &amp; buyer answers
          </h2>
          <p className="text-xs text-zinc-300">
            Command your storefront AST and discount catalog in plain English, and tune how shoppers interact with {config.personaName || 'Store AI'}.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>{config.enabled ? 'Customer Concierge Live' : 'Customer Concierge Paused'}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Seller Sidekick AI */}
        <div className="lg:col-span-6 flex h-[560px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink text-white">
                <Sparkles className="h-4 w-4 text-emerald-300" />
              </div>
              <div>
                <div className="text-sm font-semibold text-zinc-900">Seller Assistant AI</div>
                <div className="text-[11px] text-zinc-500">
                  Direct AST edits, promo codes &amp; merchandising actions
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 p-4">
            <AnimatePresence initial={false}>
              {aiMessages.map((m, idx) => (
                <motion.div
                  key={idx}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-ink text-white'
                        : 'border border-zinc-200 bg-white text-zinc-800 shadow-xs'
                    }`}
                  >
                    <p>{m.content}</p>
                    {m.changes && m.changes.length > 0 ? (
                      <ul className="mt-2 space-y-1 border-t border-zinc-100 pt-2 text-[11px] text-emerald-700">
                        {m.changes.map((c, i) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <Check className="h-3 w-3 shrink-0" />
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {pendingPlan ? (
            <section
              aria-label="Review AI changes"
              className="space-y-2 border-t border-amber-200 bg-amber-50 px-4 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-zinc-900">Review AI changes</div>
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-800">
                  {pluralizePlannedChanges(pendingPlan.planned.length)} proposed
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-600">
                Nothing is applied yet — confirm before these touch your store.
              </p>
              <ul className="space-y-1.5">
                {pendingPlan.planned.map((m, i) => (
                  <li
                    key={`${m.kind}-${i}`}
                    className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5"
                  >
                    <span className="mt-0.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-700">
                      {PLANNED_KIND_LABEL[m.kind] ?? m.kind}
                    </span>
                    <span className="flex-1 text-[11px] leading-relaxed text-zinc-700">{m.summary}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[10px] leading-relaxed text-zinc-500">
                Website edits land in your site draft; promo codes, products, and product edits apply
                immediately on confirm.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={cancelPendingSellerAi}
                  disabled={applyingPlan}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmApplySellerAi()}
                  disabled={applyingPlan}
                  className="press rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40 cursor-pointer"
                >
                  {applyingPlan
                    ? 'Applying...'
                    : `Apply ${pluralizePlannedChanges(pendingPlan.planned.length)}`}
                </button>
              </div>
            </section>
          ) : null}

          <div className="border-t border-zinc-200 bg-white px-3 pt-2.5 pb-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {SIDEKICK_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={runningAi || !!pendingPlan}
                  onClick={() => void submitPrompt(qp.prompt)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-accent hover:text-accent cursor-pointer disabled:opacity-50"
                >
                  {qp.label}
                </button>
              ))}
            </div>
            <form onSubmit={handleRunSellerAi} className="flex items-center gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Create a 20% promo code FLASH20 or rewrite my hero..."
                className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
              />
              <button
                type="submit"
                disabled={runningAi || !!pendingPlan || !prompt.trim()}
                className="press rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40 cursor-pointer"
              >
                {runningAi ? 'Running...' : 'Ask AI'}
              </button>
            </form>
          </div>
        </div>

        {/* Store AI Customer Concierge Config */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-6 space-y-4 rounded-xl border border-zinc-200 bg-white p-5"
        >
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <div>
              <div className="text-sm font-semibold text-zinc-900">Customer-Facing Store AI Config</div>
              <div className="text-[11px] text-zinc-500">Live widget behavior on `/store/{store.slug}`</div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="accent-accent"
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-zinc-800">
              <span>Persona Name</span>
              <input
                value={config.personaName}
                onChange={(e) => setConfig({ ...config, personaName: e.target.value })}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-zinc-800">
              <span>Tone</span>
              <input
                value={config.tone}
                onChange={(e) => setConfig({ ...config, tone: e.target.value })}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs font-medium text-zinc-800">
            <span>System Guardrails &amp; Policies</span>
            <textarea
              rows={3}
              value={config.systemRules}
              onChange={(e) => setConfig({ ...config, systemRules: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink"
            />
          </label>

          <div className="space-y-2 text-xs">
            <div className="font-semibold text-zinc-800">Enabled Capabilities</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['checkStock', 'Check Live Inventory'],
                  ['recommendProducts', 'Recommend Products'],
                  ['checkOrderStatus', 'Check Order Status'],
                  ['prepareCartActions', 'Prepare Cart Actions'],
                ] as const
              ).map(([cap, label]) => (
                <label key={cap} className="flex items-center gap-2 text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.capabilities[cap]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        capabilities: { ...config.capabilities, [cap]: e.target.checked },
                      })
                    }
                    className="accent-accent"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 pt-1 font-medium text-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoEscalateOnUncertainty}
                onChange={(e) =>
                  setConfig({ ...config, autoEscalateOnUncertainty: e.target.checked })
                }
                className="accent-amber-700"
              />
              <span>Auto-escalate &amp; notify owner when uncertain</span>
            </label>
          </div>

          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-800">AI Training FAQ Pairs</span>
              <button
                type="button"
                onClick={() =>
                  setConfig({
                    ...config,
                    faqs: [...config.faqs, { question: 'New question', answer: 'Answer' }],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add FAQ
              </button>
            </div>
            {config.faqs.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                No training FAQs yet. Click Add FAQ to teach Store AI common customer answers.
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {config.faqs.map((f, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <div className="grid flex-1 gap-1.5 sm:grid-cols-2">
                      <input
                        value={f.question}
                        placeholder="Question"
                        onChange={(e) => {
                          const next = [...config.faqs];
                          next[idx] = { ...f, question: e.target.value };
                          setConfig({ ...config, faqs: next });
                        }}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs text-zinc-900"
                      />
                      <input
                        value={f.answer}
                        placeholder="Answer"
                        onChange={(e) => {
                          const next = [...config.faqs];
                          next[idx] = { ...f, answer: e.target.value };
                          setConfig({ ...config, faqs: next });
                        }}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs text-zinc-900"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove FAQ ${idx + 1}`}
                      onClick={() =>
                        setConfig({
                          ...config,
                          faqs: config.faqs.filter((_, i) => i !== idx),
                        })
                      }
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {configError ? (
            <p role="alert" className="text-xs font-medium text-red-600">
              {configError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-3">
            {savedConfig ? <span className="text-xs font-medium text-emerald-700">Saved</span> : null}
            <button
              type="submit"
              disabled={savingConfig}
              className="press rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-50 cursor-pointer"
            >
              {savingConfig ? 'Saving...' : 'Save Store AI Rules'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 12. ONLINE STORE & LIVE INTERACTIVE THEME GALLERY MODULE
// ============================================================================

export function OnlineStoreModule({
  store,
  website,
  demoMode,
  onWebsiteUpdated,
}: {
  store: StoreDTO;
  website: StoreWebsiteDTO;
  demoMode: boolean;
  onWebsiteUpdated: (next: StoreWebsiteDTO) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewTemplate, setPreviewTemplate] = useState<AgencyTemplate | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewPageSlug, setPreviewPageSlug] = useState<string>('');

  const filteredTemplates = useMemo(
    () => filterAgencyTemplates(AGENCY_TEMPLATES, categoryFilter, searchQuery),
    [categoryFilter, searchQuery]
  );

  const previewAst = useMemo(() => {
    if (!previewTemplate) return null;
    return instantiateTemplateAst(previewTemplate, {
      storeName: store.name,
      tagline: store.tagline,
    });
  }, [previewTemplate, store.name, store.tagline]);

  const previewPayload = useMemo(
    () =>
      previewTemplate
        ? buildTemplatePreviewPayload(previewTemplate, { storeName: store.name })
        : null,
    [previewTemplate, store.name]
  );

  useEffect(() => {
    if (!previewAst) return;
    setPreviewPageSlug(previewAst.pages[0]?.slug ?? '');
  }, [previewAst]);

  useEffect(() => {
    if (!previewTemplate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewTemplate(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewTemplate]);

  const handleApplyTemplate = async (templateId: string) => {
    const tpl = AGENCY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const nextAst = instantiateTemplateAst(tpl, {
      storeName: store.name,
      tagline: store.tagline,
    });
    setApplyingId(templateId);
    setError(null);
    try {
      if (demoMode) {
        onWebsiteUpdated({
          ...website,
          templateId,
          draftAst: nextAst,
          publishedAst: nextAst,
          publishedAt: new Date().toISOString(),
        });
      } else {
        const saved = await sellerApi.saveWebsite(store.id, {
          templateId,
          draftAst: nextAst,
          publish: true,
        });
        onWebsiteUpdated(saved);
      }
      if (previewTemplate?.id === templateId) {
        setPreviewTemplate(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply template.');
    } finally {
      setApplyingId(null);
    }
  };

  const activeThemeName =
    AGENCY_TEMPLATES.find((t) => t.id === website.templateId)?.name ?? website.templateId;

  return (
    <div className="space-y-6">
      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-6">
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Online Storefront
          </div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Active Theme: {activeThemeName}
          </h2>
          <p className="text-xs text-zinc-500">
            {website.publishedAt
              ? `Published live • Last updated ${new Date(website.publishedAt).toLocaleString()}`
              : 'Draft saved — publish inside Visual Editor to make changes live.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`/store/${store.slug}${demoMode ? '?demo=1' : ''}`}
            target="_blank"
            rel="noreferrer"
            className="press inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            <span>View Live Store</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={`/seller/editor?storeId=${store.id}${demoMode ? '&demo=1' : ''}`}
            className="press inline-flex items-center gap-1.5 rounded-lg bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-ink-strong"
          >
            <Paintbrush className="h-3.5 w-3.5" />
            <span>Customize in Visual Editor</span>
          </a>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="h-4 w-4 text-accent" />
            <h3 className="text-sm font-semibold text-zinc-900">
              {AGENCY_TEMPLATES.length} Agency Storefront Themes — Preview Live Before Applying
            </h3>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search theme name or style..."
              aria-label="Search themes"
              className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 outline-none focus:border-ink"
            />
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-ink text-white'
                : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            All Categories
          </button>
          {BUSINESS_TAXONOMY.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                categoryFilter === cat.id
                  ? 'bg-ink text-white'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {filteredTemplates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-xs text-zinc-500">
            No themes match &ldquo;{searchQuery}&rdquo;. Try clearing your filter.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTemplates.map((tpl, idx) => {
              const isCurrent = website.templateId === tpl.id;
              return (
                <motion.div
                  key={tpl.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.22,
                    delay: prefersReducedMotion ? 0 : Math.min(idx, 8) * 0.03,
                  }}
                  className={`card-lift overflow-hidden rounded-xl border bg-white ${
                    isCurrent ? 'border-accent ring-2 ring-accent/25' : 'border-zinc-200'
                  }`}
                >
                  <div className="group relative aspect-[16/9] overflow-hidden bg-zinc-100">
                    <img
                      src={tpl.previewImageUrl}
                      alt={tpl.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 via-black/30 to-transparent px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        {[tpl.theme.palette.primary, tpl.theme.palette.accent, tpl.theme.palette.background].map(
                          (swatch, i) => (
                            <span
                              key={i}
                              className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-xs"
                              style={{ backgroundColor: swatch }}
                              title={swatch}
                            />
                          )
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewViewport('desktop');
                          setPreviewTemplate(tpl);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 shadow-sm hover:bg-white cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Live Preview</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-zinc-900">{tpl.name}</div>
                        <div className="text-[11px] text-zinc-500">
                          {tpl.theme.typography.displayFont} / {tpl.theme.typography.bodyFont}
                        </div>
                      </div>
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
                        {tpl.badge}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 line-clamp-2">{tpl.description}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewViewport('desktop');
                          setPreviewTemplate(tpl);
                        }}
                        className="press inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        disabled={applyingId === tpl.id}
                        onClick={() => void handleApplyTemplate(tpl.id)}
                        className={`press flex-1 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-accent-soft text-accent border border-accent-border'
                            : 'bg-ink text-white hover:bg-ink-strong'
                        }`}
                      >
                        {applyingId === tpl.id
                          ? 'Applying...'
                          : isCurrent
                            ? 'Active Theme'
                            : 'Apply Theme'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Interactive Storefront Theme Preview Modal */}
      <AnimatePresence>
        {previewTemplate && previewAst ? (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Live preview of ${previewTemplate.name}`}
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col bg-zinc-950/80 backdrop-blur-xs p-3 sm:p-5"
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
              className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-white shadow-2xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3">
                <div className="flex items-center gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        {previewTemplate.name}
                      </span>
                      <span className="rounded bg-zinc-200 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                        {previewTemplate.badge}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Interactive preview for {store.name} · {previewTemplate.theme.typography.displayFont} / {previewTemplate.theme.typography.bodyFont}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
                    {previewAst.pages.map((pg) => (
                      <button
                        key={pg.slug}
                        type="button"
                        onClick={() => setPreviewPageSlug(pg.slug)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          previewPageSlug === pg.slug
                            ? 'bg-zinc-900 text-white'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {pg.title}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
                    <button
                      type="button"
                      aria-label="Desktop preview"
                      onClick={() => setPreviewViewport('desktop')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        previewViewport === 'desktop'
                          ? 'bg-ink text-white'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Desktop</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Mobile preview"
                      onClick={() => setPreviewViewport('mobile')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        previewViewport === 'mobile'
                          ? 'bg-ink text-white'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Mobile</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={applyingId === previewTemplate.id}
                    onClick={() => void handleApplyTemplate(previewTemplate.id)}
                    className="press inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-strong disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>
                      {applyingId === previewTemplate.id ? 'Applying...' : 'Apply & Publish Theme'}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={() => setPreviewTemplate(null)}
                    className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto bg-zinc-200/80 p-3 sm:p-6">
                <div
                  className={`mx-auto overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-xl transition-all duration-300 ${
                    previewViewport === 'mobile' ? 'max-w-[390px]' : 'w-full'
                  }`}
                >
                  <StorefrontRenderer
                    store={previewPayload?.store ?? store}
                    ast={previewAst}
                    products={previewPayload?.products ?? []}
                    collections={previewPayload?.collections ?? []}
                    reviews={previewPayload?.reviews ?? []}
                    activePageSlug={previewPageSlug}
                    onChangePage={setPreviewPageSlug}
                    demoMode
                    isMobilePreview={previewViewport === 'mobile'}
                  />
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ============================================================================
// Blog Posts module (migration 2026 — the 09:28Z directive's last core-page
// class). Sellers draft, publish, edit and delete plain-text posts; the
// storefront renders them at /store/<slug>/blog with Article structured data
// only once at least one post is live (no posts = no blog anywhere — the
// platform never fabricates a content page).
// ============================================================================

interface PostsModuleProps {
  store: StoreDTO;
  posts: StorePostDTO[];
  demoMode: boolean;
  postsLoadMore?: LoadMoreHandle;
  onPostsChange: (next: StorePostDTO[]) => void;
}

interface PostFormState {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  coverUrl: string;
  status: 'draft' | 'published';
}

const EMPTY_POST_FORM: PostFormState = {
  title: '',
  slug: '',
  excerpt: '',
  body: '',
  coverUrl: '',
  status: 'draft',
};

export function PostsModule({ store, posts, demoMode, postsLoadMore, onPostsChange }: PostsModuleProps) {
  const prefersReducedMotion = useReducedMotion();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PostFormState>(EMPTY_POST_FORM);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const publishedCount = posts.filter((p) => p.status === 'published').length;

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_POST_FORM);
    setError(null);
    setFormOpen(true);
    topRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const openEdit = (post: StorePostDTO) => {
    setEditingId(post.id);
    setForm({
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt ?? '',
      body: post.body ?? '',
      coverUrl: post.coverUrl ?? '',
      status: post.status,
    });
    setError(null);
    setFormOpen(true);
    topRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_POST_FORM);
    setError(null);
  };

  const handleUploadCover = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (demoMode) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setForm((f) => ({ ...f, coverUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    try {
      const url = await uploadMediaAsset('store-assets', store.id, file);
      setForm((f) => ({ ...f, coverUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload cover image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    setError(null);
    setBusy(true);
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim() || undefined,
      excerpt: form.excerpt.trim(),
      body: form.body.trim(),
      coverUrl: form.coverUrl.trim() || undefined,
      status: form.status,
    };
    try {
      if (demoMode) {
        if (editingId) {
          onPostsChange(
            posts.map((p) =>
              p.id === editingId
                ? {
                    ...p,
                    ...payload,
                    slug: payload.slug ?? p.slug,
                    excerpt: payload.excerpt ?? '',
                    coverUrl: payload.coverUrl ?? null,
                    updatedAt: new Date().toISOString(),
                  }
                : p,
            ),
          );
        } else {
          onPostsChange([
            {
              id: `post-${Date.now()}`,
              storeId: store.id,
              slug: payload.slug || slugifyStorePostTitle(payload.title),
              title: payload.title,
              excerpt: payload.excerpt ?? '',
              body: payload.body ?? '',
              coverUrl: payload.coverUrl ?? null,
              status: payload.status ?? 'draft',
              publishedAt: payload.status === 'published' ? new Date().toISOString() : null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            ...posts,
          ]);
        }
        closeForm();
      } else if (editingId) {
        const updated = await sellerApi.updatePost(store.id, editingId, {
          title: payload.title,
          slug: payload.slug,
          excerpt: payload.excerpt ?? '',
          body: payload.body,
          coverUrl: payload.coverUrl ?? null,
          status: payload.status,
        });
        onPostsChange(posts.map((p) => (p.id === updated.id ? updated : p)));
        closeForm();
      } else {
        const created = await sellerApi.createPost(store.id, payload);
        onPostsChange([created, ...posts]);
        closeForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the post.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublish = async (post: StorePostDTO) => {
    const nextStatus = post.status === 'published' ? 'draft' : 'published';
    setError(null);
    setBusy(true);
    try {
      if (demoMode) {
        onPostsChange(
          posts.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  status: nextStatus,
                  publishedAt:
                    nextStatus === 'published' ? p.publishedAt ?? new Date().toISOString() : p.publishedAt,
                  updatedAt: new Date().toISOString(),
                }
              : p,
          ),
        );
      } else {
        const updated = await sellerApi.updatePost(store.id, post.id, { status: nextStatus });
        onPostsChange(posts.map((p) => (p.id === updated.id ? updated : p)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update the post status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (post: StorePostDTO) => {
    if (confirmDeleteId !== post.id) {
      setConfirmDeleteId(post.id);
      return;
    }
    setConfirmDeleteId(null);
    setError(null);
    setBusy(true);
    try {
      if (demoMode) {
        onPostsChange(posts.filter((p) => p.id !== post.id));
      } else {
        await sellerApi.deletePost(store.id, post.id);
        onPostsChange(posts.filter((p) => p.id !== post.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete the post.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div ref={topRef} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-zinc-900">
            <Newspaper className="h-5 w-5 text-zinc-700" />
            Blog Posts
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            {posts.length === 0
              ? 'Draft your first story — the storefront Blog page and sitemap entry appear the moment one post is live.'
              : `${posts.length} post${posts.length === 1 ? '' : 's'} · ${publishedCount} published · live at /store/${store.slug}/blog`}
          </p>
        </div>
        {!formOpen ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-strong cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New post
          </button>
        ) : null}
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <AnimatePresence initial={false}>
        {formOpen ? (
          <motion.form
            key={editingId ?? 'create'}
            initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleSubmit}
            className="overflow-hidden rounded-xl border border-zinc-200 bg-white"
          >
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  {editingId ? 'Edit post' : 'New post'}
                </h3>
                <button
                  type="button"
                  onClick={closeForm}
                  aria-label="Close post form"
                  className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-700">Title</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  maxLength={120}
                  required
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                  placeholder="Studio notes: how the new collection came together"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-700">
                  Slug <span className="font-normal text-zinc-500">(optional — derived from the title when left blank)</span>
                </span>
                <input
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') }))}
                  maxLength={80}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                  placeholder={form.title ? slugifyStorePostTitle(form.title) : 'studio-notes-fall-release'}
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-700">
                  Excerpt <span className="font-normal text-zinc-500">(optional, shown on cards and share previews)</span>
                </span>
                <textarea
                  value={form.excerpt}
                  onChange={(e) => setForm((f) => ({ ...f, excerpt: e.target.value }))}
                  maxLength={300}
                  rows={2}
                  className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                  placeholder="One honest sentence about what the reader will get."
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-700">Body (plain text — paragraphs render as written)</span>
                <textarea
                  value={form.body}
                  onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                  maxLength={20000}
                  rows={10}
                  required
                  className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-sm leading-6 text-zinc-900 focus:border-zinc-500 focus:outline-none"
                  placeholder={'Write the post. Blank lines separate paragraphs.'}
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-700">Cover image URL (optional)</span>
                <div className="mt-1 flex gap-2">
                  <input
                    value={form.coverUrl}
                    onChange={(e) => setForm((f) => ({ ...f, coverUrl: e.target.value }))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                    placeholder="https://…"
                  />
                  <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadCover(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700">
                  Status
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as PostFormState['status'] }))}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none"
                  >
                    <option value="draft">Draft — only you can see it</option>
                    <option value="published">Published — live on your storefront</option>
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={busy || !form.title.trim() || !form.body.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {editingId ? 'Save changes' : 'Create post'}
                </button>
              </div>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      {posts.length === 0 && !formOpen ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-10 text-center">
          <p className="text-sm text-zinc-600">No posts yet.</p>
          <p className="mt-1 text-xs text-zinc-500">
            A published post is what turns the blog on: the storefront gains a Blog link, the blog
            page, and search-engine entries with Article structured data.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {posts.map((post) => {
            const dateLabel = post.publishedAt
              ? new Date(post.publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
              : null;
            const isDeleting = confirmDeleteId === post.id;
            return (
              <li
                key={post.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 transition-shadow hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          post.status === 'published'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        {post.status === 'published' ? 'Published' : 'Draft'}
                      </span>
                      {dateLabel ? <span className="text-xs text-zinc-500">{dateLabel}</span> : null}
                      <span className="truncate text-xs text-zinc-400">/{post.slug}</span>
                    </div>
                    <h3 className="mt-1.5 truncate text-sm font-semibold text-zinc-900">{post.title}</h3>
                    {post.excerpt ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-600">{post.excerpt}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(post)}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTogglePublish(post)}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
                    >
                      {post.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(post)}
                      aria-label={isDeleting ? 'Confirm delete post' : 'Delete post'}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                        isDeleting
                          ? 'border-rose-300 bg-rose-50 text-rose-700'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {isDeleting ? 'Confirm' : ''}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {postsLoadMore ? <LoadMoreButton handle={postsLoadMore} label="blog posts" /> : null}
    </div>
  );
}
