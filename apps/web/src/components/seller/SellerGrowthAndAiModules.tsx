'use client';

import React, { useEffect, useRef, useState } from 'react';
import { SITE_ORIGIN, storeUrl } from '@/lib/site-config';
import {
  Activity,
  Bot,
  Check,
  Copy,
  ExternalLink,
  LayoutTemplate,
  Paintbrush,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  ChatConversationDTO,
  ChatMessageDTO,
  PageBuilderAST,
  ProductDTO,
  StoreDTO,
  StoreWebsiteDTO,
} from '@easyshop/shared';
import { AGENCY_TEMPLATES, instantiateTemplateAst } from '@/lib/templates';
import {
  buildSellerAssistantWelcome,
  computeAnalyticsBarPct,
  countUnreadNotifications,
  markAllNotificationsReadInList,
  markNotificationReadInList,
  pickNextChatConversationId,
} from '@/lib/seller-studio-helpers';
import {
  formatMoneyCents,
  sellerApi,
  uploadMediaAsset,
  type AnalyticsPayload,
  type DiscountDTO,
  type SellerNotificationDTO,
  type StoreAIConfigDTO,
  type StoreContentDTO,
} from '@/lib/studio-api';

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
  const [selectedId, setSelectedId] = useState<string | null>(chats[0]?.conversation.id ?? null);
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

  const activeThread = chats.find((c) => c.conversation.id === selectedId) ?? chats[0] ?? null;

  useEffect(() => {
    if (demoMode || !activeThread) return;
    const convId = activeThread.conversation.id;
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
          if (!cancelled && chatsRef.current.find((c) => c.conversation.id === convId)?.messages.length === 0) {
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
  }, [demoMode, activeThread?.conversation.id, store.id]);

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
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-stone-900">Chats & Human Handoff</h2>
        <p className="text-xs text-stone-500">
          Inspect Store AI transcripts, jump into live human mode for escalations, or hand threads back to AI.
        </p>
      </div>
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
          {chats.length === 0 ? (
            <p className="p-6 text-center text-xs text-stone-500">No shopper conversations yet.</p>
          ) : (
            chats.map((thread) => {
              const active = activeThread?.conversation.id === thread.conversation.id;
              const isEsc = thread.conversation.mode === 'escalated';
              return (
                <button
                  key={thread.conversation.id}
                  type="button"
                  onClick={() => setSelectedId(thread.conversation.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    active ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs truncate">
                      {thread.conversation.customerName || 'Shopper'}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        isEsc
                          ? 'bg-amber-100 text-amber-900'
                          : thread.conversation.mode === 'human'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {thread.conversation.mode}
                    </span>
                  </div>
                  <p className={`mt-1 text-[11px] truncate ${active ? 'text-white/75' : 'text-stone-500'}`}>
                    {thread.messages[thread.messages.length - 1]?.content ?? 'No messages'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8 flex h-[500px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {activeThread ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3">
                <div>
                  <div className="font-semibold text-sm text-stone-900">
                    {activeThread.conversation.customerName || 'Shopper Thread'}
                  </div>
                  {activeThread.conversation.escalatedReason ? (
                    <div className="text-xs text-amber-700">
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
                      className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Take Over Human Mode</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleModeChange('resume')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 cursor-pointer"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      <span>Resume Store AI</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 bg-stone-50 p-4">
                {activeThread.messages.map((m) => {
                  const isCustomer = m.senderRole === 'customer';
                  return (
                    <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                      <span className="mb-1 text-[10px] font-medium uppercase text-stone-400">
                        {m.senderRole === 'customer'
                          ? 'Customer'
                          : m.senderRole === 'seller'
                            ? 'You (Seller)'
                            : 'Store AI'}
                      </span>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isCustomer
                            ? 'border border-stone-200 bg-white text-stone-900'
                            : m.senderRole === 'seller'
                              ? 'bg-stone-900 text-white'
                              : 'border border-zinc-200 bg-zinc-50 text-zinc-800'
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSendReply} className="flex items-center gap-2 border-t border-stone-200 p-3">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a direct seller reply (switches thread to Human mode)..."
                  className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-xs outline-none focus:border-stone-900"
                />
                <button
                  type="submit"
                  disabled={busy || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-stone-500">
              Select a conversation to view transcript and intervene.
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
  const [seoTitle, setSeoTitle] = useState(store.seoTitle || store.name);
  const [seoDescription, setSeoDescription] = useState(store.seoDescription || store.tagline);
  const [ogImageUrl, setOgImageUrl] = useState(store.ogImageUrl || store.coverUrl || '');
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSeoTitle(store.seoTitle || store.name);
    setSeoDescription(store.seoDescription || store.tagline);
    setOgImageUrl(store.ogImageUrl || store.coverUrl || '');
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
  ]);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/store/${store.slug}`
      : storeUrl(store.slug);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (!demoMode) {
        const updated = await sellerApi.updateStore(store.id, {
          seoTitle,
          seoDescription,
          ogImageUrl: ogImageUrl || undefined,
        });
        onStoreUpdate(updated);
      } else {
        onStoreUpdate({ ...store, seoTitle, seoDescription, ogImageUrl });
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save SEO metadata.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-stone-900">Growth, SEO & Social Share Card</h2>
        <p className="text-xs text-stone-500">
          Customize OpenGraph metadata dynamically injected on live `/store/{store.slug}` links.
        </p>
      </div>
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 space-y-4 rounded-2xl border border-stone-200 bg-white p-6"
        >
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs text-stone-700">{shareUrl}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white border border-stone-300 px-2.5 py-1 text-xs font-medium cursor-pointer shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <label className="block space-y-1 text-xs font-medium">
            <span>SEO Meta Title</span>
            <input
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium">
            <span>SEO Meta Description</span>
            <textarea
              rows={3}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium">
            <span>OpenGraph Share Image URL</span>
            <input
              value={ogImageUrl}
              onChange={(e) => setOgImageUrl(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
            />
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            {saved ? <span className="text-xs text-emerald-700 font-medium">SEO Saved</span> : null}
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save SEO Settings'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
            Live Social Share Preview
          </div>
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            <div className="aspect-[1.91/1] bg-stone-100 overflow-hidden">
              {ogImageUrl ? (
                <img
                  src={ogImageUrl}
                  alt={seoTitle}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : null}
            </div>
            <div className="p-4 space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-stone-400">
                {SITE_ORIGIN.replace(/^https?:\/\//, '')}/store/{store.slug}
              </div>
              <div className="font-semibold text-sm text-stone-900 line-clamp-1">{seoTitle}</div>
              <div className="text-xs text-stone-600 line-clamp-2">{seoDescription}</div>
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
  const [kind, setKind] = useState<'announcement' | 'policy' | 'page' | 'media'>('announcement');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      <div>
        <h2 className="text-xl font-semibold text-stone-900">Contents, Policies & Media Library</h2>
        <p className="text-xs text-stone-500">
          Manage storefront announcements, shipping/return policy blocks, and uploaded brand assets.
        </p>
      </div>
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleCreate} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as StoreContentDTO['kind'])}
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs"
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
            placeholder="Entry Title"
            className="sm:col-span-2 rounded-lg border border-stone-300 px-3 py-2 text-xs"
          />
        </div>
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Body text or policy details..."
          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1">
            <input
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="Optional Media URL"
              className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Asset</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleUpload(e.target.files?.[0])} />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Adding...' : 'Add Content'}
          </button>
        </div>
      </form>

      <div className="grid gap-3">
        {contents.map((item) => (
          <div key={item.id} className="flex items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-stone-600">
                  {item.kind}
                </span>
                <span className="font-semibold text-sm text-stone-900">{item.title}</span>
              </div>
              <p className="text-xs text-stone-600">{item.body}</p>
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
              className="text-stone-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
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
  const maxDayRev = Math.max(1, ...analytics.timeseries.map((d) => d.revenueCents));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-stone-900">Analytics & Live View</h2>
          <p className="text-xs text-stone-500">
            Real-time active shoppers, 30-day revenue velocity, and storefront funnel conversion.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
          <Activity className="h-4 w-4 text-emerald-600" />
          <span className="tabular-nums">{analytics.liveVisitorsCount} Active Visitors Now</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <div className="text-xs text-stone-500">30-Day Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {formatMoneyCents(analytics.revenueCents30d, store.currency)}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <div className="text-xs text-stone-500">Orders Completed (30d)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{analytics.ordersCount30d}</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <div className="text-xs text-stone-500">Conversion Rate</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {analytics.conversionRatePct.toFixed(1)}%
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-stone-900">Daily Revenue Trend</h3>
          {analytics.timeseries.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 text-xs text-stone-500">
              No daily order activity recorded in this window yet.
            </div>
          ) : (
            <div className="flex h-48 items-stretch gap-2 pt-3">
              {analytics.timeseries.map((pt) => {
                const pct = computeAnalyticsBarPct(pt.revenueCents, maxDayRev);
                return (
                  <div key={pt.date} className="flex h-full flex-1 flex-col items-center gap-1.5">
                    <div className="text-[10px] font-medium text-stone-500 tabular-nums">
                      {formatMoneyCents(pt.revenueCents, store.currency).replace('.00', '')}
                    </div>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        data-testid="analytics-revenue-bar"
                        className={`w-full rounded-t-md transition-all ${
                          pt.revenueCents > 0 ? 'bg-stone-900' : 'bg-stone-200'
                        }`}
                        style={{ height: `${pct}%` }}
                        title={`${pt.date}: ${pt.orders} orders (${formatMoneyCents(pt.revenueCents, store.currency)})`}
                      />
                    </div>
                    <div className="text-[10px] text-stone-500">{pt.date}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-stone-900">Conversion Funnel</h3>
          {(
            [
              ['Storefront Views', Number(analytics.funnel.pageViews ?? 0)],
              ['Product Views', Number(analytics.funnel.productViews ?? 0)],
              ['Add to Cart', Number(analytics.funnel.addToCarts ?? 0)],
              ['Checkout Starts', Number(analytics.funnel.checkoutStarts ?? 0)],
              ['Orders Completed', Number(analytics.funnel.ordersCompleted ?? 0)],
            ] as const
          ).map(([label, val]) => {
            const funnelMax = Math.max(
              1,
              Number(analytics.funnel.pageViews ?? 0),
              Number(analytics.funnel.productViews ?? 0),
              Number(analytics.funnel.ordersCompleted ?? 0)
            );
            const width =
              val <= 0 ? 0 : Math.min(100, Math.max(6, Math.round((val / funnelMax) * 100)));
            return (
              <div key={label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-stone-600">{label}</span>
                  <span className="font-semibold tabular-nums">{val.toLocaleString()}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-stone-100">
                  <div className="h-2 rounded-full bg-stone-900" style={{ width: `${width}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-5 py-3 text-sm font-semibold">Top Products</div>
        <table className="w-full min-w-[420px] text-left text-xs">
          <thead className="border-b border-stone-100 bg-stone-50 text-stone-500">
            <tr>
              <th className="px-5 py-2.5">Product</th>
              <th className="px-5 py-2.5">Units Sold</th>
              <th className="px-5 py-2.5">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {analytics.topProducts.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-5 py-6 text-center text-stone-500">
                  No completed product sales in this window yet.
                </td>
              </tr>
            ) : (
              analytics.topProducts.map((tp) => (
                <tr key={tp.productId}>
                  <td className="px-5 py-3 font-medium text-stone-900">{tp.title}</td>
                  <td className="px-5 py-3 tabular-nums">{tp.unitsSold}</td>
                  <td className="px-5 py-3 font-semibold tabular-nums">
                    {formatMoneyCents(tp.revenueCents, store.currency)}
                  </td>
                </tr>
              ))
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unreadCount = countUnreadNotifications(notifications);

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
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-stone-900">Notifications</h2>
          <p className="text-xs text-stone-500">
            Escalation alerts, new orders, return requests, and storefront contact leads.
          </p>
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleMarkAllRead()}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
          >
            Mark all read ({unreadCount})
          </button>
        ) : null}
      </div>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-xs text-stone-500">
            All caught up — zero unread notifications.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-4 rounded-2xl border p-4 ${
                n.isRead ? 'border-stone-200 bg-white' : 'border-stone-900 bg-amber-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-stone-900">{n.title}</span>
                  {!n.isRead ? (
                    <span className="rounded bg-stone-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      New
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-stone-600">{n.body}</p>
                <p className="text-[11px] text-stone-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              {!n.isRead ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkRead(n.id)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Mark Read
                </button>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 11. AGENTIC WORKSPACE (SELLER ASSISTANT AI + STORE AI CONFIG)
// ============================================================================
export function AgenticAiModule({
  store,
  aiConfig,
  demoMode,
  onAiConfigChange,
  onAstUpdatedFromAi,
  onProductCreatedFromAi,
  onDiscountCreatedFromAi,
}: {
  store: StoreDTO;
  aiConfig: StoreAIConfigDTO;
  demoMode: boolean;
  onAiConfigChange: (next: StoreAIConfigDTO) => void;
  onAstUpdatedFromAi?: (nextAst: PageBuilderAST) => void;
  onProductCreatedFromAi?: (prod: ProductDTO) => void;
  onDiscountCreatedFromAi?: (disc: DiscountDTO) => void;
}) {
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
      setTimeout(() => setSavedConfig(false), 2000);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Unable to save Store AI rules.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunSellerAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text) return;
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
        const res = await sellerApi.runSellerAi(store.id, {
          message: text,
          applyMutations: true,
          history: aiMessages.map((m) => ({ role: m.role, content: m.content })),
        });
        if (res.updatedDraftAst) {
          onAstUpdatedFromAi?.(res.updatedDraftAst as PageBuilderAST);
        }
        for (const change of res.appliedChanges ?? []) {
          if (change.kind === 'product_created' && change.data) {
            onProductCreatedFromAi?.(change.data as unknown as ProductDTO);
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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-stone-900">Agentic Studio & Store AI Config</h2>
        <p className="text-xs text-stone-500">
          Use Seller Assistant AI to edit your storefront/catalog naturally, and configure customer-facing Store AI rules.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Seller Assistant AI */}
        <div className="lg:col-span-6 flex h-[540px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <div className="flex items-center gap-2 border-b border-stone-200 px-5 py-3.5">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <div>
              <div className="text-sm font-semibold text-stone-900">Seller Assistant AI</div>
              <div className="text-[11px] text-stone-500">
                Direct AST website edits, discount creation & store insights
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 bg-stone-50 p-4">
            {aiMessages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-stone-900 text-white'
                      : 'border border-stone-200 bg-white text-stone-800'
                  }`}
                >
                  <p>{m.content}</p>
                  {m.changes && m.changes.length > 0 ? (
                    <ul className="mt-2 space-y-1 border-t border-stone-100 pt-2 text-[11px] text-emerald-700">
                      {m.changes.map((c, i) => (
                        <li key={i} className="flex items-center gap-1">
                          <Check className="h-3 w-3 shrink-0" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleRunSellerAi} className="flex items-center gap-2 border-t border-stone-200 p-3">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Create a 20% promo code FLASH20 or rewrite my hero..."
              className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs outline-none focus:border-stone-900"
            />
            <button
              type="submit"
              disabled={runningAi || !prompt.trim()}
              className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
            >
              {runningAi ? 'Running...' : 'Ask AI'}
            </button>
          </form>
        </div>

        {/* Store AI Customer Concierge Config */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-6 space-y-4 rounded-2xl border border-stone-200 bg-white p-5"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div className="text-sm font-semibold text-stone-900">Customer-Facing Store AI Config</div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium">
              <span>Persona Name</span>
              <input
                value={config.personaName}
                onChange={(e) => setConfig({ ...config, personaName: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Tone</span>
              <input
                value={config.tone}
                onChange={(e) => setConfig({ ...config, tone: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs font-medium">
            <span>System Guardrails & Policies</span>
            <textarea
              rows={3}
              value={config.systemRules}
              onChange={(e) => setConfig({ ...config, systemRules: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
            />
          </label>

          <div className="space-y-2 text-xs">
            <div className="font-semibold text-stone-700">Enabled Capabilities</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['checkStock', 'Check Live Inventory'],
                  ['recommendProducts', 'Recommend Products'],
                  ['checkOrderStatus', 'Check Order Status'],
                  ['prepareCartActions', 'Prepare Cart Actions'],
                ] as const
              ).map(([cap, label]) => (
                <label key={cap} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.capabilities[cap]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        capabilities: { ...config.capabilities, [cap]: e.target.checked },
                      })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 pt-1 font-medium text-amber-800">
              <input
                type="checkbox"
                checked={config.autoEscalateOnUncertainty}
                onChange={(e) =>
                  setConfig({ ...config, autoEscalateOnUncertainty: e.target.checked })
                }
              />
              <span>Auto-escalate & notify owner when uncertain</span>
            </label>
          </div>

          <div className="space-y-2 border-t border-stone-100 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-700">AI Training FAQ Pairs</span>
              <button
                type="button"
                onClick={() =>
                  setConfig({
                    ...config,
                    faqs: [...config.faqs, { question: 'New question', answer: 'Answer' }],
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-stone-100 px-2 py-1 text-[11px] font-medium cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add FAQ
              </button>
            </div>
            {config.faqs.length === 0 ? (
              <p className="text-[11px] text-stone-400">
                No training FAQs yet. Click Add FAQ to teach Store AI common customer answers.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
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
                        className="rounded border border-stone-200 px-2 py-1 text-xs"
                      />
                      <input
                        value={f.answer}
                        placeholder="Answer"
                        onChange={(e) => {
                          const next = [...config.faqs];
                          next[idx] = { ...f, answer: e.target.value };
                          setConfig({ ...config, faqs: next });
                        }}
                        className="rounded border border-stone-200 px-2 py-1 text-xs"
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
                      className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {configError ? (
            <p role="alert" className="text-xs font-medium text-rose-600">{configError}</p>
          ) : null}

          <div className="flex items-center justify-end gap-3">
            {savedConfig ? <span className="text-xs text-emerald-700 font-medium">Saved</span> : null}
            <button
              type="submit"
              disabled={savingConfig}
              className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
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
// 12. ONLINE STORE & 26-TEMPLATE LAUNCHPAD MODULE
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
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply template.');
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
            Online Storefront
          </div>
          <h2 className="text-xl font-semibold text-stone-900">
            Active Theme: {AGENCY_TEMPLATES.find((t) => t.id === website.templateId)?.name ?? website.templateId}
          </h2>
          <p className="text-xs text-stone-500">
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            <span>View Live Store</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={`/seller/editor?storeId=${store.id}${demoMode ? '&demo=1' : ''}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-stone-800"
          >
            <Paintbrush className="h-3.5 w-3.5" />
            <span>Customize in Visual Editor</span>
          </a>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <LayoutTemplate className="h-4 w-4 text-stone-600" />
          <h3 className="text-sm font-semibold text-stone-900">
            26 Agency Storefront Templates (All 13 Business Categories)
          </h3>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {AGENCY_TEMPLATES.map((tpl) => {
            const isCurrent = website.templateId === tpl.id;
            return (
              <div
                key={tpl.id}
                className={`overflow-hidden rounded-2xl border bg-white transition-all ${
                  isCurrent ? 'border-stone-900 ring-2 ring-stone-900' : 'border-stone-200'
                }`}
              >
                <div className="aspect-[16/9] bg-stone-100 overflow-hidden">
                  <img
                    src={tpl.previewImageUrl}
                    alt={tpl.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-stone-900">{tpl.name}</span>
                    <span className="text-[10px] font-medium text-stone-500">{tpl.badge}</span>
                  </div>
                  <p className="text-xs text-stone-600 line-clamp-2">{tpl.description}</p>
                  <button
                    type="button"
                    disabled={applyingId === tpl.id}
                    onClick={() => void handleApplyTemplate(tpl.id)}
                    className={`w-full rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-stone-100 text-stone-900'
                        : 'bg-stone-900 text-white hover:bg-stone-800'
                    }`}
                  >
                    {applyingId === tpl.id
                      ? 'Applying...'
                      : isCurrent
                        ? 'Active Template (Re-Apply)'
                        : 'Apply Template & Publish'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
