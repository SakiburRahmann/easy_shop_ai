import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BUSINESS_TAXONOMY,
  type ChatConversationDTO,
  type ChatMessageDTO,
  type OrderDTO,
  type ProductDTO,
  type SellerAIPlannedMutation,
  type SellerAIResponse,
  type StoreDTO,
} from '@easyshop/shared';
import { WEB_APP_URL, apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../lib/api';
import {
  buildMobileTemplateAst,
  getMobileTemplatesForCategory,
  getSellerNextOrderStatuses,
  groupAbandonedCarts,
  type RawAbandonedCartItemRow,
} from '../lib/commerce-helpers';
import {
  subscribeSellerChats,
  subscribeSellerTranscript,
} from '../lib/seller-chat-realtime';
import {
  INITIAL_REALTIME_FLAGS,
  nextRealtimeFlags,
  resolveSellerChatsPollMs,
  resolveSellerTranscriptPollMs,
  shouldCatchUp,
  type RealtimeFlags,
} from '../lib/seller-chat-polling';
import { formatTimeAgo } from '../lib/time-ago';
import { useAuth } from '../context/AuthContext';
import { useCart, type NotificationItem } from '../context/CartContext';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, EmptyView, LoadingView, PrimaryButton } from '../components/UIKit';
import { SellerAIConfirmSheet } from '../components/SellerAIConfirmSheet';
import {
  formatNotificationAge,
  sellerNotificationTone,
  sortForSellerFeed,
  splitSellerNotifications,
} from '../lib/seller-notifications';
import {
  nextLeadStatus,
  type CustomersLeadsPayload,
  type SellerCustomerRow,
  type SellerLeadRow,
} from '../lib/seller-lead-flow';
import {
  buildAnalyticsCards,
  setupChecklistProgress,
  type SellerOverviewKpis,
  type SellerSetupChecklist,
} from '../lib/seller-analytics';
import {
  CONTENT_KINDS,
  validateContentForm,
  type ContentFormInput,
  type StoreContentRow,
} from '../lib/seller-content';
import {
  buildCheckoutPreviewSentence,
  clampShippingProfile,
  DEFAULT_SHIPPING_PROFILE,
  formatTaxBpsPercent,
  mapShippingProfileRow,
  toUpsertPayload,
  type ShippingProfileDTO,
} from '../lib/seller-shipping';

type SellerTab = 'home' | 'analytics' | 'products' | 'orders' | 'customers' | 'chats' | 'discounts' | 'shipping' | 'contents' | 'ai' | 'store';

interface SellerReturnRow {
  id: string;
  order_id: string;
  status: string;
  reason: string;
  refund_cents?: number | null;
  orders?: { order_number?: string; total_cents?: number } | null;
}

interface SellerQuoteRow {
  id: string;
  status: string;
  customer_name: string;
  customer_email: string;
  quantity: number;
  target_price_cents?: number | null;
  quoted_unit_cents?: number | null;
  notes?: string | null;
  seller_response?: string | null;
  products?: { title?: string; slug?: string } | null;
}

/** Fields the discounts tab renders (GET /seller/stores/:id/discounts rows). */
interface SellerDiscountRow {
  id: string;
  code: string;
  type: string;
  value: number;
}

export function SellerDashboardScreen() {
  const { ownedStores, refreshProfile } = useAuth();
  const { notifications, markNotificationRead } = useCart();
  const [notifOpen, setNotifOpen] = useState(false);
  const { sellerAlerts } = splitSellerNotifications(notifications);
  const sortedAlerts = sortForSellerFeed(sellerAlerts);
  const sellerUnread = sellerAlerts.filter((n) => !n.isRead).length;
  const [stores, setStores] = useState<StoreDTO[]>(ownedStores);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(ownedStores[0]?.id ?? null);
  const [tab, setTab] = useState<SellerTab>('home');

  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const overviewKpis = overview?.kpis as SellerOverviewKpis | undefined;
  const overviewChecklist = overview?.setupChecklist as SellerSetupChecklist | undefined;
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [returnsList, setReturnsList] = useState<SellerReturnRow[]>([]);
  const [quotesList, setQuotesList] = useState<SellerQuoteRow[]>([]);
  const [abandonedCartRows, setAbandonedCartRows] = useState<RawAbandonedCartItemRow[]>([]);
  const [chats, setChats] = useState<ChatConversationDTO[]>([]);
  const [activeChat, setActiveChat] = useState<{
    conversation: ChatConversationDTO;
    messages: ChatMessageDTO[];
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [discounts, setDiscounts] = useState<SellerDiscountRow[]>([]);
  const [customers, setCustomers] = useState<SellerCustomerRow[]>([]);
  const [contents, setContents] = useState<StoreContentRow[]>([]);
  const [contentForm, setContentForm] = useState<ContentFormInput>({
    kind: 'announcement',
    title: '',
    body: '',
    slug: '',
    mediaUrl: '',
    isPublished: true,
  });
  const [contentBusy, setContentBusy] = useState(false);
  const [leads, setLeads] = useState<SellerLeadRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Order / Quote / Nudge inputs
  const [trackingByOrder, setTrackingByOrder] = useState<Record<string, string>>({});
  const [quotePriceById, setQuotePriceById] = useState<Record<string, string>>({});
  const [quoteNoteById, setQuoteNoteById] = useState<Record<string, string>>({});
  const [nudgeCodeByCart, setNudgeCodeByCart] = useState<Record<string, string>>({});

  // Create Store Modal
  const [createStoreOpen, setCreateStoreOpen] = useState(ownedStores.length === 0);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreSlug, setNewStoreSlug] = useState('');
  const [newCatIdx, setNewCatIdx] = useState(0);
  const [newSubIdx, setNewSubIdx] = useState(0);

  // Product Create / Edit Form
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodPrice, setProdPrice] = useState('49.00');
  const [prodStock, setProdStock] = useState('25');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodStatus, setProdStatus] = useState<'active' | 'draft' | 'archived'>('active');
  const [prodType, setProdType] = useState<'physical' | 'digital' | 'service'>('physical');

  // Discount Form
  const [discCode, setDiscCode] = useState('');
  const [discPct, setDiscPct] = useState('15');

  // Markets, Shipping & Tax (web MarketsShippingModule parity)
  const [shippingForm, setShippingForm] = useState<ShippingProfileDTO | null>(null);
  const [shippingSaving, setShippingSaving] = useState(false);
  const [shippingSaved, setShippingSaved] = useState(false);
  const [shippingError, setShippingError] = useState<string | null>(null);

  // Seller AI & Customer Store AI Config
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLog, setAiLog] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  // Audit D7: dry-run result awaiting the seller's confirm — no mutation is
  // applied until they explicitly accept it in the sheet.
  const [aiPendingPlan, setAiPendingPlan] = useState<{
    message: string;
    planned: SellerAIPlannedMutation[];
  } | null>(null);
  const [aiApplying, setAiApplying] = useState(false);
  const [storeAiEnabled, setStoreAiEnabled] = useState(true);
  const [storeAiPersona, setStoreAiPersona] = useState('');
  const [storeAiTone, setStoreAiTone] = useState('warm, helpful, concise');
  const [aiConfigSaving, setAiConfigSaving] = useState(false);

  // Storefront Template Selection
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('minimal-editorial');

  const loadStores = useCallback(async () => {
    try {
      const { data } = await apiGet<StoreDTO[]>('/seller/stores');
      setStores(data ?? []);
      if (!activeStoreId && data?.[0]) setActiveStoreId(data[0].id);
    } catch {
      setStores(ownedStores);
    }
  }, [activeStoreId, ownedStores]);

  useEffect(() => {
    void loadStores();
  }, [loadStores]);

  const loadStoreData = useCallback(async () => {
    if (!activeStoreId) return;
    setLoading(true);
    try {
      const [ov, pr, or, ret, qu, ab, ch, di, cu, co, cfg, sh] = await Promise.allSettled([
        apiGet<Record<string, unknown>>(`/seller/stores/${activeStoreId}/overview`),
        apiGet<ProductDTO[]>(`/seller/stores/${activeStoreId}/products`),
        apiGet<OrderDTO[]>(`/seller/stores/${activeStoreId}/orders`),
        apiGet<SellerReturnRow[]>(`/seller/stores/${activeStoreId}/returns`),
        apiGet<SellerQuoteRow[]>(`/seller/stores/${activeStoreId}/quotes`),
        apiGet<RawAbandonedCartItemRow[]>(`/seller/stores/${activeStoreId}/abandoned-carts`),
        apiGet<ChatConversationDTO[]>(`/seller/stores/${activeStoreId}/chats`),
        apiGet<SellerDiscountRow[]>(`/seller/stores/${activeStoreId}/discounts`),
        apiGet<CustomersLeadsPayload>(`/seller/stores/${activeStoreId}/customers`),
        apiGet<StoreContentRow[]>(`/seller/stores/${activeStoreId}/contents`),
        apiGet<Record<string, unknown>>(`/seller/stores/${activeStoreId}/ai-config`),
        apiGet<unknown[]>(`/seller/stores/${activeStoreId}/shipping`),
      ]);
      if (ov.status === 'fulfilled') setOverview(ov.value.data);
      if (pr.status === 'fulfilled') setProducts(pr.value.data ?? []);
      if (or.status === 'fulfilled') setOrders(or.value.data ?? []);
      if (ret.status === 'fulfilled') setReturnsList(ret.value.data ?? []);
      if (qu.status === 'fulfilled') setQuotesList(qu.value.data ?? []);
      if (ab.status === 'fulfilled') setAbandonedCartRows(ab.value.data ?? []);
      if (ch.status === 'fulfilled') setChats(ch.value.data ?? []);
      if (di.status === 'fulfilled') setDiscounts(di.value.data ?? []);
      if (co.status === 'fulfilled') setContents(Array.isArray(co.value.data) ? co.value.data : []);
      if (cu.status === 'fulfilled') {
        setCustomers(cu.value.data?.customers ?? []);
        setLeads(cu.value.data?.leads ?? []);
      }
      if (cfg.status === 'fulfilled' && cfg.value.data) {
        const d = cfg.value.data;
        setStoreAiEnabled(Boolean(d.enabled ?? true));
        setStoreAiPersona(String(d.personaName ?? d.persona_name ?? 'Store Concierge'));
        setStoreAiTone(String(d.tone ?? 'warm, helpful, concise'));
      }
      // sh is index 11 (mind the destructure order if you add more calls)
      if (sh.status === 'fulfilled') setShippingForm(mapShippingProfileRow(sh.value.data));
      else setShippingForm(mapShippingProfileRow(undefined));
    } finally {
      setLoading(false);
    }
  }, [activeStoreId]);

  useEffect(() => {
    void loadStoreData();
  }, [loadStoreData]);

  // --- Audit D3 (PR #295): seller-side realtime. Previously the seller app
  // learned about new customer messages, escalations and takeovers ONLY via
  // manual reloads. RLS (`chat_conv_participant` / `chat_msgs_participant`)
  // authorizes the store owner's own session for both subscriptions.
  const refreshChats = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const { data } = await apiGet<ChatConversationDTO[]>(
        `/seller/stores/${activeStoreId}/chats`
      );
      setChats(data);
    } catch {
      // A quiet failure here leaves the previous list visible; the next
      // successful loadStoreData or tab switch recovers.
    }
  }, [activeStoreId]);

  // D4 parity: consume the channel status the D3 wiring already surfaces.
  // Flags are mirrored in a ref so status changes never re-subscribe.
  const chatsRealtimeRef = useRef<RealtimeFlags>(INITIAL_REALTIME_FLAGS);
  const [chatsRealtime, setChatsRealtime] = useState<RealtimeFlags>(INITIAL_REALTIME_FLAGS);

  // Live conversations list: any conversation row change in this store.
  useEffect(() => {
    if (!activeStoreId) return;
    chatsRealtimeRef.current = INITIAL_REALTIME_FLAGS;
    setChatsRealtime(INITIAL_REALTIME_FLAGS);
    const dispose = subscribeSellerChats(activeStoreId, {
      onConversationsChanged: () => void refreshChats(),
      onStatus: (status) => {
        const prev = chatsRealtimeRef.current;
        // first live transition after a dark period: resync what was missed
        if (shouldCatchUp(prev, status)) void refreshChats();
        chatsRealtimeRef.current = nextRealtimeFlags(prev, status);
        setChatsRealtime(chatsRealtimeRef.current);
      },
    });
    return dispose;
  }, [activeStoreId, refreshChats]);

  // Chats-list fallback poll (D4 parity): realtime-aware, not a constant
  // companion — 0 (no interval at all) while SUBSCRIBED, 15s while the
  // channel is connecting or degraded so a silent realtime death can never
  // freeze the seller's inbox until the next manual tab switch.
  useEffect(() => {
    if (!activeStoreId) return;
    const pollMs = resolveSellerChatsPollMs(chatsRealtime);
    if (pollMs === 0) return;
    const timer = setInterval(() => void refreshChats(), pollMs);
    return () => clearInterval(timer);
  }, [activeStoreId, chatsRealtime, refreshChats]);

  // Refetch one conversation (transcript). useCallback so the realtime
  // subscription and the fallback-poll effects can name it as a dependency
  // without resubscribing the channel on every render.
  const openConversation = useCallback(async (convId: string) => {
    if (!activeStoreId) return;
    try {
      const { data } = await apiGet<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>(
        `/seller/stores/${activeStoreId}/chats/${convId}`
      );
      setActiveChat(data);
    } catch (err) {
      Alert.alert('Chat Error', err instanceof Error ? err.message : 'Unable to load conversation');
    }
  }, [activeStoreId]);

  // Live open transcript: new messages in the conversation being viewed.
  // openConversation is the useCallback above — stable across renders while
  // activeStoreId holds, so listing it as a dependency does not resubscribe
  // on every render (fixes the react-hooks/exhaustive-deps debt the hoisted
  // declaration left on this effect).
  const openConversationId = activeChat?.conversation.id ?? null;
  const transcriptRealtimeRef = useRef<RealtimeFlags>(INITIAL_REALTIME_FLAGS);
  const [transcriptRealtime, setTranscriptRealtime] = useState<RealtimeFlags>(INITIAL_REALTIME_FLAGS);
  useEffect(() => {
    if (!openConversationId || !activeStoreId) return;
    transcriptRealtimeRef.current = INITIAL_REALTIME_FLAGS;
    setTranscriptRealtime(INITIAL_REALTIME_FLAGS);
    const dispose = subscribeSellerTranscript(openConversationId, {
      onMessage: () => {
        void openConversation(openConversationId);
        void refreshChats();
      },
      onStatus: (status) => {
        const prev = transcriptRealtimeRef.current;
        if (shouldCatchUp(prev, status)) void openConversation(openConversationId);
        transcriptRealtimeRef.current = nextRealtimeFlags(prev, status);
        setTranscriptRealtime(transcriptRealtimeRef.current);
      },
    });
    return dispose;
  }, [openConversationId, activeStoreId, refreshChats, openConversation]);

  // Open-transcript fallback poll — same policy as the list, only while a
  // conversation is actually open.
  useEffect(() => {
    if (!activeStoreId || !openConversationId) return;
    const pollMs = resolveSellerTranscriptPollMs({
      conversationOpen: true,
      flags: transcriptRealtime,
    });
    if (pollMs === 0) return;
    const convId = openConversationId;
    const timer = setInterval(() => void openConversation(convId), pollMs);
    return () => clearInterval(timer);
  }, [activeStoreId, openConversationId, transcriptRealtime, openConversation]);

  const activeStore = stores.find((s) => s.id === activeStoreId) ?? stores[0] ?? null;
  const templatesForStore = getMobileTemplatesForCategory(activeStore?.categoryId);

  useEffect(() => {
    const recommended = getMobileTemplatesForCategory(activeStore?.categoryId)[0];
    if (recommended) {
      setSelectedTemplateId(recommended.id);
    }
  }, [activeStore?.id, activeStore?.categoryId]);

  const groupedAbandoned = groupAbandonedCarts(abandonedCartRows);

  async function handleCreateStore() {
    const cat = BUSINESS_TAXONOMY[newCatIdx] ?? BUSINESS_TAXONOMY[0];
    if (!cat) return;
    const sub = cat.subcategories[newSubIdx] ?? cat.subcategories[0];
    if (!sub) return;
    const slug = (newStoreSlug.trim() || newStoreName.trim())
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    if (newStoreName.trim().length < 2 || slug.length < 2) {
      Alert.alert('Invalid store', 'Enter a store name and valid slug.');
      return;
    }
    const recommendedTpl = getMobileTemplatesForCategory(cat.id)[0]?.id ?? 'minimal-editorial';
    try {
      const { data } = await apiPost<{ store: StoreDTO }>('/stores', {
        name: newStoreName.trim(),
        slug,
        tagline: `${cat.name} storefront`,
        description: `Curated ${sub.name} storefront powered by EasyShop AI.`,
        categoryId: cat.id,
        subcategoryId: sub.id,
        templateId: recommendedTpl,
        currency: 'USD',
      });
      setCreateStoreOpen(false);
      setNewStoreName('');
      setNewStoreSlug('');
      await refreshProfile();
      await loadStores();
      if (data?.store?.id) setActiveStoreId(data.store.id);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to create store');
    }
  }

  function resetProductForm() {
    setEditingProdId(null);
    setProdTitle('');
    setProdPrice('49.00');
    setProdStock('25');
    setProdImageUrl('');
    setProdStatus('active');
    setProdType('physical');
  }

  function startEditProduct(product: ProductDTO) {
    setEditingProdId(product.id);
    setProdTitle(product.title);
    setProdPrice((product.priceCents / 100).toFixed(2));
    setProdStock(String(product.stockQty ?? 0));
    setProdImageUrl(product.images?.[0] ?? '');
    setProdStatus((product.status as 'active' | 'draft' | 'archived') || 'active');
    setProdType(product.fulfillmentType || 'physical');
  }

  async function handleSaveProduct() {
    if (!activeStoreId || !prodTitle.trim()) return;
    const priceCents = Math.max(100, Math.round((parseFloat(prodPrice) || 29) * 100));
    const stockQty = Math.max(0, parseInt(prodStock, 10) || 0);
    const trimmedImage = prodImageUrl.trim();
    try {
      if (editingProdId) {
        await apiPatch(`/seller/stores/${activeStoreId}/products/${editingProdId}`, {
          title: prodTitle.trim(),
          fulfillmentType: prodType,
          priceCents,
          stockQty,
          status: prodStatus,
          ...(trimmedImage ? { images: [trimmedImage] } : { images: [] }),
        });
        resetProductForm();
        await loadStoreData();
        Alert.alert('Updated', 'Product changes saved.');
      } else {
        const slug = `${prodTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
        await apiPost(`/seller/stores/${activeStoreId}/products`, {
          title: prodTitle.trim(),
          slug,
          subtitle: `${prodType} listing`,
          description: `${prodTitle.trim()} available at ${activeStore?.name ?? 'our store'}.`,
          fulfillmentType: prodType,
          categoryId: activeStore?.categoryId || 'other-general',
          subcategoryId: activeStore?.subcategoryId || 'general-store',
          priceCents,
          stockQty,
          status: prodStatus,
          images: trimmedImage ? [trimmedImage] : [],
        });
        resetProductForm();
        await loadStoreData();
        Alert.alert('Created', 'Product published to store & marketplace.');
      }
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save product');
    }
  }

  function confirmDeleteProduct(product: ProductDTO) {
    if (!activeStoreId) return;
    Alert.alert('Delete Product', `Remove "${product.title}" from your catalog?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiDelete(`/seller/stores/${activeStoreId}/products/${product.id}`);
              if (editingProdId === product.id) resetProductForm();
              await loadStoreData();
            } catch (err) {
              Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete product');
            }
          })();
        },
      },
    ]);
  }

  async function handleUpdateOrderStatus(
    orderId: string,
    status: 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  ) {
    if (!activeStore) return;
    try {
      const customTracking = (trackingByOrder[orderId] || '').trim();
      await apiPatch(`/seller/stores/${activeStore.id}/orders/${orderId}/status`, {
        status,
        trackingNumber:
          status === 'shipped'
            ? customTracking || `TRK-${Date.now().toString(36).toUpperCase()}`
            : undefined,
      });
      await loadStoreData();
      Alert.alert('Order Updated', `Order status changed to ${status}.`);
    } catch (err) {
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Unable to update order');
    }
  }

  async function handleResolveReturn(returnId: string, status: 'approved' | 'rejected' | 'refunded') {
    if (!activeStore) return;
    try {
      await apiPatch(`/seller/stores/${activeStore.id}/returns/${returnId}`, {
        status,
        sellerNote: `Marked ${status} from Seller Studio Mobile`,
      });
      await loadStoreData();
      Alert.alert('Return Updated', `Return request marked ${status}.`);
    } catch (err) {
      Alert.alert('Return Error', err instanceof Error ? err.message : 'Unable to resolve return');
    }
  }

  async function handleRespondQuote(quote: SellerQuoteRow, status: 'quoted' | 'declined') {
    if (!activeStore) return;
    try {
      const rawPrice = quotePriceById[quote.id];
      const quotedUnitCents =
        status === 'quoted' && rawPrice && rawPrice.trim()
          ? Math.max(0, Math.round(parseFloat(rawPrice) * 100))
          : quote.target_price_cents ?? undefined;
      await apiPatch(`/seller/stores/${activeStore.id}/quotes/${quote.id}`, {
        status,
        quotedUnitCents,
        sellerResponse:
          (quoteNoteById[quote.id] || '').trim() ||
          (status === 'quoted' ? 'Custom wholesale pricing offered.' : 'Unable to fulfill at this target.'),
      });
      await loadStoreData();
      Alert.alert('Quote Updated', `Quote marked ${status}.`);
    } catch (err) {
      Alert.alert('Quote Error', err instanceof Error ? err.message : 'Unable to update quote');
    }
  }

  async function handleNudgeCart(cartId: string) {
    if (!activeStore) return;
    try {
      const code = (nudgeCodeByCart[cartId] || '').trim().toUpperCase();
      await apiPost(`/seller/stores/${activeStore.id}/abandoned-carts/${cartId}/nudge`, {
        ...(code ? { discountCode: code } : {}),
        message: 'Your items are still reserved in your cart!',
      });
      await loadStoreData();
      Alert.alert('Nudge Sent', 'Shopper notified.');
    } catch (err) {
      Alert.alert('Nudge Failed', err instanceof Error ? err.message : 'Unable to notify shopper');
    }
  }

  async function handleSaveShipping() {
    if (!activeStoreId || !shippingForm) return;
    setShippingSaving(true);
    setShippingError(null);
    const normalized = clampShippingProfile(shippingForm);
    try {
      const { data } = await apiPut<unknown>(`/seller/stores/${activeStoreId}/shipping`, toUpsertPayload(normalized));
      const saved = mapShippingProfileRow(data);
      setShippingForm(saved);
      setShippingSaved(true);
      setTimeout(() => setShippingSaved(false), 2000);
    } catch (err) {
      setShippingError(err instanceof Error ? err.message : 'Unable to save shipping settings.');
    } finally {
      setShippingSaving(false);
    }
  }

  async function handleCreateDiscount() {
    if (!activeStoreId || !discCode.trim()) return;
    try {
      await apiPost(`/seller/stores/${activeStoreId}/discounts`, {
        code: discCode.trim().toUpperCase(),
        description: `${discPct}% off promo`,
        type: 'percentage',
        value: Math.min(90, Math.max(5, parseInt(discPct, 10) || 10)),
        minOrderCents: 0,
        isActive: true,
      });
      setDiscCode('');
      await loadStoreData();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to create discount');
    }
  }

  async function handleSetLeadStatus(leadId: string) {
    const lead = leads.find((l) => l.id === leadId);
    const status = nextLeadStatus(lead?.status);
    const prev = leads;
    setLeads((rows) => rows.map((l) => (l.id === leadId ? { ...l, status } : l)));
    try {
      await apiPatch(`/seller/stores/${activeStoreId}/leads/${leadId}`, { status });
    } catch (err) {
      setLeads(prev);
      Alert.alert('Lead update failed', err instanceof Error ? err.message : 'Could not update lead');
    }
  }

  async function handleCreateContent() {
    const validation = validateContentForm(contentForm);
    if (!validation.ok) {
      Alert.alert('Check the form', validation.error);
      return;
    }
    setContentBusy(true);
    try {
      const { data } = await apiPost<StoreContentRow>(
        `/seller/stores/${activeStoreId}/contents`,
        validation.payload
      );
      setContents((rows) => [data, ...rows]);
      setContentForm({ kind: 'announcement', title: '', body: '', slug: '', mediaUrl: '', isPublished: true });
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Could not save content');
    } finally {
      setContentBusy(false);
    }
  }

  async function handleDeleteContent(row: StoreContentRow) {
    const prev = contents;
    setContents((rows) => rows.filter((r) => r.id !== row.id));
    try {
      await apiDelete(`/seller/stores/${activeStoreId}/contents/${row.id}`);
    } catch (err) {
      setContents(prev);
      Alert.alert('Delete failed', err instanceof Error ? err.message : 'Could not delete content');
    }
  }

  async function toggleHandoff(conv: ChatConversationDTO) {
    if (!activeStoreId) return;
    const path =
      conv.mode === 'human'
        ? `/seller/stores/${activeStoreId}/chats/${conv.id}/resume-ai`
        : `/seller/stores/${activeStoreId}/chats/${conv.id}/takeover`;
    try {
      await apiPost(path);
      await openConversation(conv.id);
      await loadStoreData();
    } catch (err) {
      Alert.alert('Chat Error', err instanceof Error ? err.message : 'Unable to switch chat mode');
    }
  }

  async function sendSellerReply(convId: string) {
    if (!activeStoreId || !replyText.trim()) return;
    if (replyBusy) return; // audit D5: double-tap on Send must not double-post
    const content = replyText.trim();
    setReplyBusy(true);
    setReplyText('');
    try {
      const { data } = await apiPost<ChatMessageDTO>(
        `/seller/stores/${activeStoreId}/chats/${convId}/reply`,
        { content }
      );
      if (data) {
        // Optimistic append of the server-acknowledged row (audit D5): no full
        // transcript re-fetch needed — the endpoint returns the inserted message.
        setActiveChat((prev) =>
          prev && prev.conversation.id === convId
            ? { ...prev, messages: [...prev.messages, data] }
            : prev
        );
        // The reply endpoint flips the conversation to human mode server-side;
        // mirror it locally so the list badge matches without a re-fetch.
        setChats((rows) =>
          rows.map((r) => (r.id === convId && r.mode !== 'human' ? { ...r, mode: 'human' } : r))
        );
      } else {
        setReplyText(content);
      }
    } catch (err) {
      setReplyText(content); // restore the draft — a failed send never eats input
      Alert.alert('Reply Failed', err instanceof Error ? err.message : 'Unable to send reply');
    } finally {
      setReplyBusy(false);
    }
  }

  async function handleSaveStoreAiConfig() {
    if (!activeStoreId) return;
    setAiConfigSaving(true);
    try {
      await apiPut(`/seller/stores/${activeStoreId}/ai-config`, {
        enabled: storeAiEnabled,
        personaName: storeAiPersona.trim() || `${activeStore?.name ?? 'Store'} Concierge`,
        tone: storeAiTone.trim() || 'warm, helpful, concise',
      });
      Alert.alert('Saved', 'Customer Store AI settings updated.');
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save Store AI settings');
    } finally {
      setAiConfigSaving(false);
    }
  }

  async function runSellerAI() {
    if (!activeStoreId || !aiPrompt.trim()) return;
    const prompt = aiPrompt.trim();
    setAiPrompt('');
    setAiBusy(true);
    try {
      // Audit D7 (charter: state-changing AI tools require explicit user
      // confirmation): always dry-run first. If the assistant plans mutations
      // we show them for review; only pure Q&A skips the confirm step.
      const { data } = await apiPost<SellerAIResponse>(`/seller/stores/${activeStoreId}/ai`, {
        message: prompt,
        applyMutations: false,
      });
      if (data.plannedMutations && data.plannedMutations.length > 0) {
        const planned = data.plannedMutations;
        setAiPendingPlan({ message: prompt, planned });
        setAiLog((prev) => [
          `You: ${prompt}`,
          `Seller AI: proposes ${planned.length} change(s) — review below.`,
          ...prev,
        ]);
      } else {
        setAiLog((prev) => [`You: ${prompt}`, `Seller AI: ${data.reply}`, ...prev]);
      }
    } catch (err) {
      setAiLog((prev) => [
        `Error: ${err instanceof Error ? err.message : 'Seller AI unavailable'}`,
        ...prev,
      ]);
    } finally {
      setAiBusy(false);
    }
  }

  async function confirmApplySellerAI() {
    if (!activeStoreId || !aiPendingPlan || aiApplying) return;
    const { message } = aiPendingPlan;
    setAiApplying(true);
    try {
      const { data } = await apiPost<SellerAIResponse>(`/seller/stores/${activeStoreId}/ai`, {
        message,
        applyMutations: true,
      });
      const changeLines = (data.appliedChanges ?? []).map((c) => `Applied: ${c.summary}`);
      setAiLog((prev) => [`You: ${message} (confirmed)`, `Seller AI: ${data.reply}`, ...changeLines, ...prev]);
      setAiPendingPlan(null);
      await loadStoreData();
    } catch (err) {
      setAiLog((prev) => [
        `Error: ${err instanceof Error ? err.message : 'Seller AI unavailable — plan kept for retry'}`,
        ...prev,
      ]);
    } finally {
      setAiApplying(false);
    }
  }

  function cancelPlannedSellerAI() {
    setAiPendingPlan(null);
    setAiLog((prev) => ['Cancelled — no changes applied.', ...prev]);
  }

  async function publishTemplateAst() {
    if (!activeStore) return;
    try {
      const ast = buildMobileTemplateAst({
        templateId: selectedTemplateId,
        storeName: activeStore.name,
        tagline: activeStore.tagline || activeStore.description,
      });
      await apiPut(`/seller/stores/${activeStore.id}/website`, {
        templateId: selectedTemplateId,
        draftAst: ast,
        publish: true,
      });
      Alert.alert('Published', `Live storefront updated at ${WEB_APP_URL}/store/${activeStore.slug}`);
    } catch (err) {
      Alert.alert('Publish Failed', err instanceof Error ? err.message : 'Unable to publish storefront');
    }
  }

  const selCat = BUSINESS_TAXONOMY[newCatIdx] ?? BUSINESS_TAXONOMY[0];

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {stores.map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.storePill, s.id === activeStore?.id ? styles.pillActive : null]}
              onPress={() => setActiveStoreId(s.id)}
            >
              <Text style={[styles.pillTxt, s.id === activeStore?.id ? { color: '#FFFFFF' } : null]}>
                {s.name}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.newStorePill} onPress={() => setCreateStoreOpen(true)}>
            <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 12 }}>+ New Store</Text>
          </TouchableOpacity>
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(['home', 'analytics', 'products', 'orders', 'customers', 'chats', 'discounts', 'shipping', 'contents', 'ai', 'store'] as SellerTab[]).map(
            (t) => (
              <TouchableOpacity
                key={t}
                style={[styles.tabPill, tab === t ? styles.pillActive : null]}
                onPress={() => setTab(t)}
              >
                <Text style={[styles.tabTxt, tab === t ? { color: '#FFFFFF' } : null]}>{t}</Text>
              </TouchableOpacity>
            )
          )}
        </ScrollView>
      </View>

      {!activeStore ? (
        <EmptyView
          title="Launch your first store"
          subtitle="Pick from 13 business categories and start selling in seconds."
          actionLabel="Create Store"
          onAction={() => setCreateStoreOpen(true)}
        />
      ) : loading && !overview ? (
        <LoadingView label="Loading seller studio..." />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          {tab === 'home' && (
            <View style={{ gap: 12 }}>
              {/* Seller notifications center (audit improvement item 1):
                  chat/escalation/AI-unavailable alerts already flow from the
                  server for the store owner — they just never had a surface
                  here. Live updates ride the CartContext realtime
                  subscription, no extra polling. */}
              <View style={styles.card}>
                <TouchableOpacity
                  onPress={() => setNotifOpen(true)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <Text style={styles.title}>Notifications</Text>
                  <Badge
                    label={sellerUnread > 0 ? `${sellerUnread} new` : 'All read'}
                    tone={sellerUnread > 0 ? 'danger' : 'neutral'}
                  />
                </TouchableOpacity>
                {sortedAlerts.length === 0 ? (
                  <Text style={styles.muted}>
                    No seller alerts yet. Chat requests, escalations and customer messages will appear here.
                  </Text>
                ) : (
                  <View style={{ gap: 6, marginTop: 8 }}>
                    {sortedAlerts.slice(0, 3).map((n: NotificationItem) => (
                      <TouchableOpacity
                        key={n.id}
                        onPress={() => {
                          if (!n.isRead) void markNotificationRead(n.id);
                        }}
                        style={[
                          styles.subItem,
                          !n.isRead ? { backgroundColor: COLORS.primarySoft } : null,
                        ]}
                      >
                        <Text style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                          {n.title}
                        </Text>
                        <Text style={styles.muted}>{formatNotificationAge(n.createdAt)}</Text>
                      </TouchableOpacity>
                    ))}
                    {sortedAlerts.length > 3 ? (
                      <TouchableOpacity onPress={() => setNotifOpen(true)}>
                        <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 12 }}>
                          View all {sortedAlerts.length}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
              </View>
              <View style={styles.card}>
                <Text style={styles.title}>{activeStore.name} Overview</Text>
              <Text style={styles.muted}>
                Orders: {orders.length} · Products: {products.length} · Active Chats: {chats.length}
              </Text>
              <Text style={styles.muted}>
                Returns: {returnsList.length} · B2B Quotes: {quotesList.length} · Abandoned Carts:{' '}
                {groupedAbandoned.length}
              </Text>
              <Text style={styles.muted}>
                GMV: {formatMoney(overviewKpis?.totalRevenueCents ?? Number(overview?.revenueCents ?? 0))} · Live
                Visitors: {overviewKpis?.liveVisitors ?? Number(overview?.liveVisitors ?? 0)}
              </Text>
              <TouchableOpacity
                style={styles.shareBtn}
                onPress={() =>
                  void Share.share({
                    message: `Visit ${activeStore.name}: ${WEB_APP_URL}/store/${activeStore.slug}`,
                  })
                }
              >
                <Text style={styles.shareTxt}>
                  Share Store URL: {WEB_APP_URL}/store/{activeStore.slug}
                </Text>
              </TouchableOpacity>
              </View>
            </View>
          )}

          {tab === 'products' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.title}>{editingProdId ? 'Edit Listing' : 'Add Listing'}</Text>
                  {editingProdId ? (
                    <TouchableOpacity onPress={resetProductForm}>
                      <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 12 }}>Cancel Edit</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Product / Service Title"
                  value={prodTitle}
                  onChangeText={setProdTitle}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Price (USD)"
                    keyboardType="decimal-pad"
                    value={prodPrice}
                    onChangeText={setProdPrice}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Stock Qty"
                    keyboardType="numeric"
                    value={prodStock}
                    onChangeText={setProdStock}
                  />
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Optional Image URL (https://...)"
                  autoCapitalize="none"
                  value={prodImageUrl}
                  onChangeText={setProdImageUrl}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['physical', 'digital', 'service'] as const).map((ft) => (
                    <TouchableOpacity
                      key={ft}
                      style={[styles.tabPill, prodType === ft ? styles.pillActive : null]}
                      onPress={() => setProdType(ft)}
                    >
                      <Text style={[styles.tabTxt, prodType === ft ? { color: '#FFFFFF' } : null]}>
                        {ft}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['active', 'draft', 'archived'] as const).map((st) => (
                    <TouchableOpacity
                      key={st}
                      style={[styles.tabPill, prodStatus === st ? styles.pillActive : null]}
                      onPress={() => setProdStatus(st)}
                    >
                      <Text style={[styles.tabTxt, prodStatus === st ? { color: '#FFFFFF' } : null]}>
                        {st}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <PrimaryButton
                  label={editingProdId ? 'Save Changes' : 'Publish Listing'}
                  onPress={() => void handleSaveProduct()}
                />
              </View>
              {products.map((p) => (
                <View key={p.id} style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontWeight: '700', fontSize: 14, flex: 1 }}>{p.title}</Text>
                    <Badge label={p.status || 'active'} tone={p.status === 'active' ? 'success' : 'primary'} />
                  </View>
                  <Text style={styles.muted}>
                    {formatMoney(p.priceCents)} · {p.fulfillmentType} · Stock {p.stockQty}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <TouchableOpacity style={styles.actionChip} onPress={() => startEditProduct(p)}>
                      <Text style={styles.actionChipTxt}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() => confirmDeleteProduct(p)}
                    >
                      <Text style={[styles.actionChipTxt, { color: COLORS.danger }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {tab === 'orders' && (
            <View style={{ gap: 12 }}>
              {orders.length === 0 && (
                <View style={styles.card}>
                  <Text style={styles.muted}>No store orders yet.</Text>
                </View>
              )}
              {orders.map((o) => {
                const nextActions = getSellerNextOrderStatuses(o.status);
                const canShip = nextActions.some((a) => a.status === 'shipped');
                return (
                  <View key={o.id} style={styles.card}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontWeight: '700' }}>#{o.orderNumber}</Text>
                      <Badge label={o.status} tone="primary" />
                    </View>
                    <Text style={styles.muted}>
                      {formatMoney(o.totalCents)} · {o.paymentMethod} ({o.paymentStatus})
                    </Text>
                    {o.trackingNumber ? (
                      <Text style={styles.muted}>Tracking: {o.trackingNumber}</Text>
                    ) : null}
                    {canShip && (
                      <TextInput
                        style={styles.input}
                        placeholder="Optional tracking number before shipping"
                        value={trackingByOrder[o.id] || ''}
                        onChangeText={(txt) =>
                          setTrackingByOrder((prev) => ({ ...prev, [o.id]: txt }))
                        }
                      />
                    )}
                    {nextActions.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {nextActions.map((act) => (
                          <TouchableOpacity
                            key={act.status}
                            style={[
                              styles.actionChip,
                              act.status === 'cancelled' ? styles.dangerChip : null,
                            ]}
                            onPress={() => void handleUpdateOrderStatus(o.id, act.status)}
                          >
                            <Text
                              style={[
                                styles.actionChipTxt,
                                act.status === 'cancelled' ? { color: COLORS.danger } : null,
                              ]}
                            >
                              {act.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}

              {returnsList.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.title}>Returns &amp; Refunds ({returnsList.length})</Text>
                  {returnsList.map((ret) => (
                    <View key={ret.id} style={styles.nestedRow}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontWeight: '700' }}>
                          #{ret.orders?.order_number || ret.order_id.slice(0, 8)}
                        </Text>
                        <Badge
                          label={ret.status}
                          tone={
                            ret.status === 'refunded' || ret.status === 'approved'
                              ? 'success'
                              : ret.status === 'rejected'
                                ? 'danger'
                                : 'primary'
                          }
                        />
                      </View>
                      <Text style={styles.muted}>{ret.reason}</Text>
                      {(ret.status === 'requested' || ret.status === 'approved') && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                          {ret.status === 'requested' && (
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => void handleResolveReturn(ret.id, 'approved')}
                            >
                              <Text style={styles.actionChipTxt}>Approve</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={styles.actionChip}
                            onPress={() => void handleResolveReturn(ret.id, 'refunded')}
                          >
                            <Text style={styles.actionChipTxt}>Refund &amp; Restock</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.actionChip, styles.dangerChip]}
                            onPress={() => void handleResolveReturn(ret.id, 'rejected')}
                          >
                            <Text style={[styles.actionChipTxt, { color: COLORS.danger }]}>Reject</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              )}

              {quotesList.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.title}>B2B Quote Requests ({quotesList.length})</Text>
                  {quotesList.map((q) => (
                    <View key={q.id} style={styles.nestedRow}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontWeight: '700' }}>
                          {q.products?.title || 'Wholesale Inquiry'} ({q.quantity}x)
                        </Text>
                        <Badge label={q.status} tone="primary" />
                      </View>
                      <Text style={styles.muted}>
                        {q.customer_name} ({q.customer_email})
                        {typeof q.target_price_cents === 'number'
                          ? ` · Target ${formatMoney(q.target_price_cents)}/unit`
                          : ''}
                      </Text>
                      {q.notes ? <Text style={styles.muted}>{q.notes}</Text> : null}
                      {q.status === 'open' || q.status === 'pending' ? (
                        <View style={{ gap: 6 }}>
                          <TextInput
                            style={styles.input}
                            placeholder="Quoted unit price (USD)"
                            keyboardType="decimal-pad"
                            value={quotePriceById[q.id] || ''}
                            onChangeText={(txt) =>
                              setQuotePriceById((prev) => ({ ...prev, [q.id]: txt }))
                            }
                          />
                          <TextInput
                            style={styles.input}
                            placeholder="Seller response note"
                            value={quoteNoteById[q.id] || ''}
                            onChangeText={(txt) =>
                              setQuoteNoteById((prev) => ({ ...prev, [q.id]: txt }))
                            }
                          />
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TouchableOpacity
                              style={styles.actionChip}
                              onPress={() => void handleRespondQuote(q, 'quoted')}
                            >
                              <Text style={styles.actionChipTxt}>Send Quote</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.actionChip, styles.dangerChip]}
                              onPress={() => void handleRespondQuote(q, 'declined')}
                            >
                              <Text style={[styles.actionChipTxt, { color: COLORS.danger }]}>
                                Decline
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}

              {groupedAbandoned.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.title}>Abandoned Carts ({groupedAbandoned.length})</Text>
                  {groupedAbandoned.map((ac) => (
                    <View key={ac.cartId} style={styles.nestedRow}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontWeight: '700' }}>{ac.customerName}</Text>
                        <Text style={styles.muted}>
                          {ac.itemCount} items · {formatMoney(ac.totalCents)}
                        </Text>
                      </View>
                      <Text style={styles.muted} numberOfLines={2}>
                        {ac.items.map((it) => `${it.title} ×${it.quantity}`).join(', ')}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Optional promo code (e.g. SAVE10)"
                          autoCapitalize="characters"
                          value={nudgeCodeByCart[ac.cartId] ?? ac.nudgeDiscountCode ?? ''}
                          onChangeText={(txt) =>
                            setNudgeCodeByCart((prev) => ({ ...prev, [ac.cartId]: txt }))
                          }
                        />
                        <TouchableOpacity
                          style={styles.actionChip}
                          onPress={() => void handleNudgeCart(ac.cartId)}
                        >
                          <Text style={styles.actionChipTxt}>Send Nudge</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === 'chats' && (
            <View style={{ gap: 12 }}>
              {/* D4 parity: realtime is degraded — say so quietly, no alarm copy. */}
              {chatsRealtime.degraded || transcriptRealtime.degraded ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color={COLORS.inkMuted} />
                  <Text style={styles.muted}>Connection unstable — retrying…</Text>
                </View>
              ) : null}
              {chats.length === 0 && !loading && (
                <EmptyView
                  title="No conversations yet"
                  subtitle="Customer chats with your Store AI appear here in real time. When someone needs a human, the conversation escalates and lights up with an unread count."
                />
              )}
              {chats.map((c) => {
                const unread = c.unreadBySeller > 0 ? c.unreadBySeller : null;
                const isActive = activeChat?.conversation.id === c.id;
                return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.card, isActive ? { borderColor: COLORS.primary, borderWidth: 1 } : null]}
                  onPress={() => void openConversation(c.id)}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Text style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                        {c.customerName || 'Customer'}
                      </Text>
                      {unread ? (
                        <View style={styles.unreadBadge}>
                          <Text style={styles.unreadBadgeText}>
                            {unread > 99 ? '99+' : String(unread)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Badge
                      label={c.mode}
                      tone={c.mode === 'escalated' ? 'danger' : c.mode === 'human' ? 'success' : 'primary'}
                    />
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    {c.escalatedReason ? (
                      <Text style={[styles.muted, { flex: 1, marginRight: 8 }]} numberOfLines={1}>
                        Reason: {c.escalatedReason}
                      </Text>
                    ) : (
                      <Text style={styles.muted}>
                        {c.mode === 'escalated'
                          ? 'Waiting for your reply'
                          : c.mode === 'human'
                            ? 'You are replying as the owner'
                            : 'Store AI is answering'}
                      </Text>
                    )}
                    <Text style={styles.muted}>{formatTimeAgo(c.lastMessageAt)}</Text>
                  </View>
                </TouchableOpacity>
                );
              })}
              {activeChat && (
                <View style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={styles.title}>Transcript</Text>
                    <TouchableOpacity onPress={() => void toggleHandoff(activeChat.conversation)}>
                      <Text style={{ color: COLORS.primary, fontWeight: '700' }}>
                        {activeChat.conversation.mode === 'human' ? 'Resume Store AI' : 'Take Over Human'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {activeChat.messages.map((m) => (
                    <Text key={m.id} style={styles.muted}>
                      [{m.senderRole}] {m.content}
                    </Text>
                  ))}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Reply as store owner..."
                      value={replyText}
                      onChangeText={setReplyText}
                    />
                    <PrimaryButton
                      label="Send"
                      onPress={() => void sendSellerReply(activeChat.conversation.id)}
                      loading={replyBusy}
                      disabled={replyBusy}
                    />
                  </View>
                </View>
              )}
            </View>
          )}

          {tab === 'discounts' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <Text style={styles.title}>Create Promo Code</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Code (e.g. SAVE20)"
                  autoCapitalize="characters"
                  value={discCode}
                  onChangeText={setDiscCode}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Discount %"
                  keyboardType="numeric"
                  value={discPct}
                  onChangeText={setDiscPct}
                />
                <PrimaryButton label="Create Discount" onPress={() => void handleCreateDiscount()} />
              </View>
              {discounts.map((d) => (
                <View key={d.id} style={styles.card}>
                  <Text style={{ fontWeight: '800' }}>{d.code}</Text>
                  <Text style={styles.muted}>
                    {d.type === 'percentage' ? `${d.value}% off` : formatMoney(d.value)}
                  </Text>
                </View>
              ))}
              {leads.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.title}>Contact Form Leads ({leads.length})</Text>
                  {leads.map((l) => (
                    <Text key={l.id} style={styles.muted}>
                      {l.name} ({l.email}): {l.message}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === 'shipping' && (() => {
            const profile = shippingForm ?? DEFAULT_SHIPPING_PROFILE;
            const currency = activeStore?.currency;
            const preview = buildCheckoutPreviewSentence(profile, (cents) => formatMoney(cents, currency));
            return (
              <View style={{ gap: 12 }}>
                <View style={styles.card}>
                  <Text style={styles.title}>Markets, Shipping &amp; Tax</Text>
                  <Text style={styles.muted}>
                    Authoritative shipping thresholds and tax basis points calculated during multi-store checkout.
                  </Text>
                </View>

                {shippingError ? (
                  <View style={styles.shipErrorBox}>
                    <Text style={styles.shipErrorTxt} accessibilityRole="alert">
                      {shippingError}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.card}>
                  <Text style={styles.shipFieldLabel}>Profile Name</Text>
                  <TextInput
                    style={styles.input}
                    value={profile.name}
                    onChangeText={(v) => setShippingForm({ ...profile, name: v })}
                    placeholder="Standard Shipping"
                  />
                  <Text style={styles.shipFieldLabel}>Target Region</Text>
                  <TextInput
                    style={styles.input}
                    value={profile.region}
                    onChangeText={(v) => setShippingForm({ ...profile, region: v })}
                    placeholder="GLOBAL"
                    autoCapitalize="characters"
                  />
                  <Text style={styles.shipFieldLabel}>Flat Shipping Rate (cents)</Text>
                  <Text style={styles.shipMoneyPreview}>= {formatMoney(profile.flatRateCents, currency)}</Text>
                  <TextInput
                    style={styles.input}
                    value={String(profile.flatRateCents)}
                    keyboardType="numeric"
                    onChangeText={(v) => setShippingForm({ ...profile, flatRateCents: Math.max(0, parseInt(v, 10) || 0) })}
                  />
                  <Text style={styles.shipFieldLabel}>Free Shipping Threshold (cents)</Text>
                  <Text style={styles.shipMoneyPreview}>
                    {profile.freeShippingThresholdCents
                      ? `= ${formatMoney(profile.freeShippingThresholdCents, currency)}`
                      : 'Disabled'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={String(profile.freeShippingThresholdCents ?? 0)}
                    keyboardType="numeric"
                    onChangeText={(v) => {
                      const val = Math.max(0, parseInt(v, 10) || 0);
                      setShippingForm({ ...profile, freeShippingThresholdCents: val > 0 ? val : null });
                    }}
                  />
                  <Text style={styles.shipFieldLabel}>Estimated Delivery Window</Text>
                  <TextInput
                    style={styles.input}
                    value={profile.estimatedDays}
                    onChangeText={(v) => setShippingForm({ ...profile, estimatedDays: v })}
                    placeholder="3-5 business days"
                  />
                  <Text style={styles.shipFieldLabel}>Tax Rate (bps, 100 = 1%)</Text>
                  <Text style={styles.shipMoneyPreview}>= {formatTaxBpsPercent(profile.taxRateBps)}</Text>
                  <TextInput
                    style={styles.input}
                    value={String(profile.taxRateBps)}
                    keyboardType="numeric"
                    onChangeText={(v) =>
                      setShippingForm({
                        ...profile,
                        taxRateBps: Math.max(0, Math.min(5000, parseInt(v, 10) || 0)),
                      })
                    }
                  />
                  <View style={styles.shipPickupRow}>
                    <Text style={styles.shipFieldLabel}>Enable Local Pickup Option at Checkout</Text>
                    <Switch
                      value={profile.localPickupEnabled}
                      onValueChange={(v) => setShippingForm({ ...profile, localPickupEnabled: v })}
                      accessibilityLabel="Enable local pickup at checkout"
                    />
                  </View>
                </View>

                <View style={styles.shipPreviewBox}>
                  <Text style={styles.shipPreviewTitle}>Checkout Calculation Preview</Text>
                  <Text style={styles.muted}>{preview}</Text>
                </View>

                <View style={styles.card}>
                  <View style={styles.shipFooterRow}>
                    {shippingSaved ? (
                      <Text style={styles.shipSavedTxt}>Saved</Text>
                    ) : (
                      <Text style={styles.shipSavedPlaceholder} />
                    )}
                    <PrimaryButton
                      label="Save Shipping Settings"
                      loading={shippingSaving}
                      onPress={() => void handleSaveShipping()}
                    />
                  </View>
                </View>
              </View>
            );
          })()}

          {tab === 'contents' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <Text style={styles.title}>Store content ({contents.length})</Text>
                <Text style={styles.muted}>
                  Announcements, policies, extra pages and media — shown on your storefront.
                </Text>
                {contents.length === 0 ? (
                  <Text style={styles.muted}>Nothing yet — create your first entry below.</Text>
                ) : (
                  contents.map((row) => (
                    <View key={row.id} style={styles.clRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: COLORS.ink }} numberOfLines={1}>
                          {row.title}
                        </Text>
                        <Text style={styles.muted} numberOfLines={1}>
                          {row.kind}
                          {row.slug ? ` · /${row.slug}` : ''}
                          {row.body ? ` — ${row.body}` : ''}
                        </Text>
                      </View>
                      <Badge label={row.is_published ? 'live' : 'draft'} tone={row.is_published ? 'success' : 'neutral'} />
                      <TouchableOpacity
                        style={styles.contentDeleteBtn}
                        onPress={() => void handleDeleteContent(row)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${row.title}`}
                      >
                        <Text style={{ color: COLORS.danger, fontWeight: '800' }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.title}>New content</Text>
                <View style={styles.chipRow}>
                  {CONTENT_KINDS.map((k) => (
                    <TouchableOpacity
                      key={k}
                      style={[styles.tabPill, contentForm.kind === k ? styles.pillActive : null]}
                      onPress={() => setContentForm((f) => ({ ...f, kind: k }))}
                    >
                      <Text style={[styles.tabTxt, contentForm.kind === k ? { color: '#FFFFFF' } : null]}>{k}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Title (e.g. Shipping Policy)"
                  value={contentForm.title}
                  onChangeText={(t) => setContentForm((f) => ({ ...f, title: t }))}
                />
                <TextInput
                  style={styles.input}
                  placeholder={contentForm.kind === 'media' ? 'Media URL (https://…)' : 'Slug (optional, e.g. shipping)'}
                  value={contentForm.kind === 'media' ? contentForm.mediaUrl : contentForm.slug}
                  onChangeText={(t) =>
                    setContentForm((f) => (contentForm.kind === 'media' ? { ...f, mediaUrl: t } : { ...f, slug: t }))
                  }
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.input, styles.contentBodyInput]}
                  placeholder="Body text"
                  value={contentForm.body}
                  onChangeText={(t) => setContentForm((f) => ({ ...f, body: t }))}
                  multiline
                />
                <TouchableOpacity
                  style={styles.checklistRow}
                  onPress={() => setContentForm((f) => ({ ...f, isPublished: !f.isPublished }))}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: contentForm.isPublished }}
                >
                  <Text style={{ color: contentForm.isPublished ? COLORS.success : COLORS.inkMuted, fontWeight: '800' }}>
                    {contentForm.isPublished ? '✓' : '○'}
                  </Text>
                  <Text style={styles.muted}>Publish immediately</Text>
                </TouchableOpacity>
                <PrimaryButton label="Save content" loading={contentBusy} onPress={() => void handleCreateContent()} />
              </View>
            </View>
          )}

          {tab === 'analytics' && (() => {
            const checklist = setupChecklistProgress(overviewChecklist);
            const cards = buildAnalyticsCards(overviewKpis, orders);
            return (
              <View style={{ gap: 12 }}>
                <View style={styles.card}>
                  <Text style={styles.title}>Setup checklist</Text>
                  <Text style={styles.muted}>
                    {checklist.done}/{checklist.total} complete ({checklist.pct}%)
                  </Text>
                  <View style={styles.checklistTrack}>
                    <View style={[styles.checklistFill, { width: `${checklist.pct}%` }]} />
                  </View>
                  {[
                    { label: 'Add your first product', ok: Boolean(overviewChecklist?.hasProducts) },
                    { label: 'Publish your website', ok: Boolean(overviewChecklist?.hasPublishedWebsite) },
                    { label: 'Upload branding (logo or cover)', ok: Boolean(overviewChecklist?.hasBranding) },
                  ].map((item) => (
                    <View key={item.label} style={styles.checklistRow}>
                      <Text style={{ color: item.ok ? COLORS.success : COLORS.inkMuted, fontWeight: '700' }}>
                        {item.ok ? '✓' : '○'}
                      </Text>
                      <Text style={[styles.muted, item.ok ? { color: COLORS.ink } : null]}>{item.label}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.card}>
                  <Text style={styles.title}>Performance</Text>
                  <View style={styles.kpiGrid}>
                    {cards.map((card) => (
                      <View key={card.label} style={styles.kpiTile}>
                        <Text style={styles.kpiValue}>
                          {card.kind === 'money'
                            ? formatMoney(card.value)
                            : card.kind === 'pct'
                              ? `${card.value}%`
                              : String(card.value)}
                        </Text>
                        <Text style={styles.kpiLabel}>{card.label}</Text>
                        {card.hint ? <Text style={styles.kpiHint}>{card.hint}</Text> : null}
                      </View>
                    ))}
                  </View>
                </View>

                {Array.isArray(overview?.recentOrders) && overview.recentOrders.length > 0 ? (
                  <View style={styles.card}>
                    <Text style={styles.title}>Recent orders</Text>
                    {overview.recentOrders.slice(0, 8).map((o: { id: string; orderNumber?: string; status?: string; totalCents?: number }) => (
                      <View key={o.id} style={styles.clRow}>
                        <Text style={{ fontWeight: '600', color: COLORS.ink, flex: 1 }} numberOfLines={1}>
                          {o.orderNumber || o.id}
                        </Text>
                        <Badge label={o.status || 'pending'} tone={o.status === 'cancelled' || o.status === 'refunded' ? 'danger' : o.status === 'delivered' || o.status === 'paid' ? 'success' : 'primary'} />
                        <Text style={{ fontWeight: '700', color: COLORS.ink }}>
                          {formatMoney(Number(o.totalCents ?? 0))}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })()}

          {tab === 'customers' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <Text style={styles.title}>Customers ({customers.length})</Text>
                {customers.length === 0 ? (
                  <Text style={styles.muted}>No customers yet — orders will land here.</Text>
                ) : (
                  customers.map((cust) => (
                    <View key={cust.customerId} style={styles.clRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: COLORS.ink }} numberOfLines={1}>
                          {cust.fullName || cust.email || 'Customer'}
                        </Text>
                        <Text style={styles.muted} numberOfLines={1}>
                          {cust.email}
                          {cust.phone ? ` · ${cust.phone}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontWeight: '800', color: COLORS.ink }}>
                          {formatMoney(cust.lifetimeSpendCents)}
                        </Text>
                        <Text style={styles.muted}>
                          {cust.ordersCount} {cust.ordersCount === 1 ? 'order' : 'orders'}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.title}>Leads ({leads.length})</Text>
                <Text style={styles.muted}>Tap a lead to advance it: new → contacted → converted → archived.</Text>
                {leads.length === 0 ? (
                  <Text style={styles.muted}>No contact-form leads yet.</Text>
                ) : (
                  leads.map((lead) => {
                    const statusTone =
                      lead.status === 'converted'
                        ? 'success'
                        : lead.status === 'contacted'
                          ? 'warning'
                          : lead.status === 'archived'
                            ? 'neutral'
                            : 'primary';
                    return (
                      <TouchableOpacity
                        key={lead.id}
                        style={styles.clRow}
                        onPress={() => void handleSetLeadStatus(lead.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Lead ${lead.name || lead.email}, status ${lead.status || 'new'}. Tap to advance.`}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '700', color: COLORS.ink }} numberOfLines={1}>
                            {lead.name || 'Walk-in lead'} · {lead.subject || 'Inquiry'}
                          </Text>
                          <Text style={styles.muted} numberOfLines={2}>
                            {lead.message || lead.email || ''}
                          </Text>
                        </View>
                        <Badge label={lead.status || 'new'} tone={statusTone} />
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {tab === 'ai' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <Text style={styles.title}>Seller Assistant AI</Text>
                <Text style={styles.muted}>
                  Edit your website design, create discounts, or query analytics via natural language.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder='e.g. "Create a 15% discount code WELCOME15 and update announcement bar"'
                  value={aiPrompt}
                  onChangeText={setAiPrompt}
                />
                <PrimaryButton
                  label="Execute Seller AI"
                  variant="secondary"
                  loading={aiBusy}
                  onPress={() => void runSellerAI()}
                />
                {aiLog.map((line, i) => (
                  <Text key={i} style={styles.muted}>
                    {line}
                  </Text>
                ))}
              </View>

              <View style={styles.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.title}>Customer Store AI</Text>
                  <Switch value={storeAiEnabled} onValueChange={setStoreAiEnabled} />
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="AI Persona Name"
                  value={storeAiPersona}
                  onChangeText={setStoreAiPersona}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Tone (e.g. warm, helpful, concise)"
                  value={storeAiTone}
                  onChangeText={setStoreAiTone}
                />
                <PrimaryButton
                  label="Save Store AI Config"
                  loading={aiConfigSaving}
                  onPress={() => void handleSaveStoreAiConfig()}
                />
              </View>
            </View>
          )}

          {tab === 'store' && (
            <View style={styles.card}>
              <Text style={styles.title}>Online Storefront &amp; Templates</Text>
              <Text style={styles.muted}>
                Shareable URL: {WEB_APP_URL}/store/{activeStore.slug}
              </Text>
              <Text style={{ fontWeight: '700', marginTop: 4 }}>Choose Storefront Template</Text>
              <View style={{ gap: 8 }}>
                {templatesForStore.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  return (
                    <TouchableOpacity
                      key={tpl.id}
                      style={[styles.tplCard, active ? styles.tplCardActive : null]}
                      onPress={() => setSelectedTemplateId(tpl.id)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={[styles.swatch, { backgroundColor: tpl.primaryColor }]} />
                        <View style={[styles.swatch, { backgroundColor: tpl.accentColor }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '700', color: COLORS.ink }}>{tpl.name}</Text>
                          <Text style={{ fontSize: 11, color: COLORS.inkMuted }}>{tpl.badge}</Text>
                        </View>
                        {active ? <Badge label="Selected" tone="primary" /> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <PrimaryButton
                label="Publish Storefront Template"
                onPress={() => void publishTemplateAst()}
              />
            </View>
          )}
        </ScrollView>
      )}

      <Modal visible={createStoreOpen} animationType="slide">
        <ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingTop: 52, gap: 12 }}>
          <Text style={styles.title}>Create New Store</Text>
          <TextInput
            style={styles.input}
            placeholder="Store Name"
            value={newStoreName}
            onChangeText={setNewStoreName}
          />
          <TextInput
            style={styles.input}
            placeholder="URL Slug (e.g. urban-thread)"
            autoCapitalize="none"
            value={newStoreSlug}
            onChangeText={setNewStoreSlug}
          />
          <Text style={{ fontWeight: '700' }}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {BUSINESS_TAXONOMY.map((c, idx) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.tabPill, newCatIdx === idx ? styles.pillActive : null]}
                onPress={() => {
                  setNewCatIdx(idx);
                  setNewSubIdx(0);
                }}
              >
                <Text style={[styles.tabTxt, newCatIdx === idx ? { color: '#FFFFFF' } : null]}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ fontWeight: '700' }}>Subcategory</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(selCat?.subcategories ?? []).map((sc, idx) => (
              <TouchableOpacity
                key={sc.id}
                style={[styles.tabPill, newSubIdx === idx ? styles.pillActive : null]}
                onPress={() => setNewSubIdx(idx)}
              >
                <Text style={[styles.tabTxt, newSubIdx === idx ? { color: '#FFFFFF' } : null]}>
                  {sc.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <PrimaryButton label="Launch Store" variant="secondary" onPress={() => void handleCreateStore()} />
          <PrimaryButton label="Cancel" variant="outline" onPress={() => setCreateStoreOpen(false)} />
        </ScrollView>
      </Modal>


      {/* Seller notifications — full list (audit improvement item 1). */}
      <Modal visible={notifOpen} animationType="slide">
        <View style={styles.screen}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 52 }}>
            <Text style={styles.title}>Notifications</Text>
            <TouchableOpacity onPress={() => setNotifOpen(false)}>
              <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 8 }}>
            {sortedAlerts.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.title}>All caught up</Text>
                <Text style={styles.muted}>
                  No seller alerts. When a customer requests a human, the Store AI escalates, or a new
                  customer message arrives while you are in human mode, it shows up here.
                </Text>
              </View>
            ) : (
              sortedAlerts.map((n: NotificationItem) => {
                const tone = sellerNotificationTone(n.type);
                const toneBg =
                  tone === 'danger'
                    ? COLORS.dangerSoft
                    : tone === 'warning'
                      ? COLORS.warningSoft
                      : tone === 'primary'
                        ? COLORS.primarySoft
                        : COLORS.surface;
                return (
                  <TouchableOpacity
                    key={n.id}
                    style={[
                      styles.card,
                      !n.isRead ? { backgroundColor: toneBg, borderColor: COLORS.border } : null,
                    ]}
                    onPress={() => {
                      if (!n.isRead) void markNotificationRead(n.id);
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ fontWeight: n.isRead ? '600' : '800', flex: 1 }}>{n.title}</Text>
                      <Text style={styles.muted}>{formatNotificationAge(n.createdAt)}</Text>
                    </View>
                    {n.body ? (
                      <Text style={styles.muted} numberOfLines={2}>
                        {n.body}
                      </Text>
                    ) : null}
                    {!n.isRead ? (
                      <Text style={{ color: COLORS.primary, fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                        Tap to mark read
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })
            )}
            {sortedAlerts.length > 0 ? (
              <Text style={styles.muted}>
                Personal shopper mail (order updates for your own purchases) stays in Account → Notifications.
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* Seller notifications — full list (audit improvement item 1). */}
      <Modal visible={notifOpen} animationType="slide">
        <View style={styles.screen}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 52 }}>
            <Text style={styles.title}>Notifications</Text>
            <TouchableOpacity onPress={() => setNotifOpen(false)}>
              <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 8 }}>
            {sortedAlerts.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.title}>All caught up</Text>
                <Text style={styles.muted}>
                  No seller alerts. When a customer requests a human, the Store AI escalates, or a new
                  customer message arrives while you are in human mode, it shows up here.
                </Text>
              </View>
            ) : (
              sortedAlerts.map((n: NotificationItem) => {
                const tone = sellerNotificationTone(n.type);
                const toneBg =
                  tone === 'danger'
                    ? COLORS.dangerSoft
                    : tone === 'warning'
                      ? COLORS.warningSoft
                      : tone === 'primary'
                        ? COLORS.primarySoft
                        : COLORS.surface;
                return (
                  <TouchableOpacity
                    key={n.id}
                    style={[
                      styles.card,
                      !n.isRead ? { backgroundColor: toneBg, borderColor: COLORS.border } : null,
                    ]}
                    onPress={() => {
                      if (!n.isRead) void markNotificationRead(n.id);
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ fontWeight: n.isRead ? '600' : '800', flex: 1 }}>{n.title}</Text>
                      <Text style={styles.muted}>{formatNotificationAge(n.createdAt)}</Text>
                    </View>
                    {n.body ? (
                      <Text style={styles.muted} numberOfLines={2}>
                        {n.body}
                      </Text>
                    ) : null}
                    {!n.isRead ? (
                      <Text style={{ color: COLORS.primary, fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                        Tap to mark read
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })
            )}
            {sortedAlerts.length > 0 ? (
              <Text style={styles.muted}>
                Personal shopper mail (order updates for your own purchases) stays in Account → Notifications.
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* Audit D7: nothing the Seller AI proposes is applied without this confirm. */}
      <SellerAIConfirmSheet
        visible={aiPendingPlan !== null}
        planned={aiPendingPlan?.planned ?? []}
        applying={aiApplying}
        onConfirm={() => void confirmApplySellerAI()}
        onCancel={cancelPlannedSellerAI}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  // Notifications center feed rows (restored: the #335 merge resolution
  // carried the subItem usage but dropped this definition from the styles
  // object — caught by mobile tsc on the #345 rebase).
  subItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  // Markets, Shipping & Tax (web MarketsShippingModule parity)
  shipFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
    marginTop: 10,
    marginBottom: 4,
  },
  shipMoneyPreview: {
    fontSize: 11,
    color: COLORS.inkMuted,
    marginBottom: 2,
  },
  shipPickupRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  shipPreviewBox: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 4,
  },
  shipPreviewTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  shipErrorBox: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  shipErrorTxt: {
    fontSize: 12,
    color: COLORS.danger,
  },
  shipFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shipSavedTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.success,
  },
  shipSavedPlaceholder: { width: 8 },
  topBar: {
    backgroundColor: COLORS.surface,
    padding: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  storePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  newStorePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primarySoft,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  pillActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  pillTxt: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  tabTxt: { fontSize: 12, fontWeight: '600', color: COLORS.ink, textTransform: 'capitalize' },
  body: { padding: 14, gap: 12, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  nestedRow: {
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 10,
    gap: 6,
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkSoft },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primarySoft,
  },
  dangerChip: {
    backgroundColor: '#FEE2E2',
  },
  actionChipTxt: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  shareBtn: {
    marginTop: 4,
    padding: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primarySoft,
  },
  shareTxt: { color: COLORS.primary, fontWeight: '700', fontSize: 12 },
  tplCard: {
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  tplCardActive: {
    borderColor: COLORS.ink,
    backgroundColor: COLORS.surface,
  },
  swatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  clRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  checklistTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceAlt,
    marginVertical: 8,
    overflow: 'hidden',
  },
  checklistFill: { height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
  checklistRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  kpiTile: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: 10,
  },
  kpiValue: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  kpiLabel: { fontSize: 11, color: COLORS.inkMuted, marginTop: 2, fontWeight: '600' },
  kpiHint: { fontSize: 10, color: COLORS.inkMuted, marginTop: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
  contentDeleteBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerSoft,
  },
  contentBodyInput: { minHeight: 90, textAlignVertical: 'top' },
});