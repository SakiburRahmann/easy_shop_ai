import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BUSINESS_TAXONOMY,
  createDefaultAst,
  type ChatConversationDTO,
  type ChatMessageDTO,
  type OrderDTO,
  type ProductDTO,
  type SellerAIResponse,
  type StoreDTO,
} from '@easyshop/shared';
import { apiGet, apiPatch, apiPost, apiPut, WEB_APP_URL } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, EmptyView, LoadingView, PrimaryButton } from '../components/UIKit';

type SellerTab = 'home' | 'products' | 'orders' | 'chats' | 'discounts' | 'ai' | 'store';

export function SellerDashboardScreen() {
  const { ownedStores, refreshProfile } = useAuth();
  const [stores, setStores] = useState<StoreDTO[]>(ownedStores);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(ownedStores[0]?.id ?? null);
  const [tab, setTab] = useState<SellerTab>('home');

  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [abandonedCarts, setAbandonedCarts] = useState<any[]>([]);
  const [chats, setChats] = useState<ChatConversationDTO[]>([]);
  const [activeChat, setActiveChat] = useState<{
    conversation: ChatConversationDTO;
    messages: ChatMessageDTO[];
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [discounts, setDiscounts] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Store Modal
  const [createStoreOpen, setCreateStoreOpen] = useState(ownedStores.length === 0);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreSlug, setNewStoreSlug] = useState('');
  const [newCatIdx, setNewCatIdx] = useState(0);
  const [newSubIdx, setNewSubIdx] = useState(0);

  // Add Product Form
  const [prodTitle, setProdTitle] = useState('');
  const [prodPrice, setProdPrice] = useState('49.00');
  const [prodType, setProdType] = useState<'physical' | 'digital' | 'service'>('physical');

  // Discount Form
  const [discCode, setDiscCode] = useState('');
  const [discPct, setDiscPct] = useState('15');

  // Seller AI
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLog, setAiLog] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);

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
      const [ov, pr, or, ab, ch, di, cu] = await Promise.allSettled([
        apiGet<Record<string, any>>(`/seller/stores/${activeStoreId}/overview`),
        apiGet<ProductDTO[]>(`/seller/stores/${activeStoreId}/products`),
        apiGet<OrderDTO[]>(`/seller/stores/${activeStoreId}/orders`),
        apiGet<any[]>(`/seller/stores/${activeStoreId}/abandoned-carts`),
        apiGet<ChatConversationDTO[]>(`/seller/stores/${activeStoreId}/chats`),
        apiGet<any[]>(`/seller/stores/${activeStoreId}/discounts`),
        apiGet<{ leads?: any[] }>(`/seller/stores/${activeStoreId}/customers`),
      ]);
      if (ov.status === 'fulfilled') setOverview(ov.value.data);
      if (pr.status === 'fulfilled') setProducts(pr.value.data ?? []);
      if (or.status === 'fulfilled') setOrders(or.value.data ?? []);
      if (ab.status === 'fulfilled') setAbandonedCarts(ab.value.data ?? []);
      if (ch.status === 'fulfilled') setChats(ch.value.data ?? []);
      if (di.status === 'fulfilled') setDiscounts(di.value.data ?? []);
      if (cu.status === 'fulfilled') setLeads(cu.value.data?.leads ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeStoreId]);

  useEffect(() => {
    void loadStoreData();
  }, [loadStoreData]);

  const activeStore = stores.find((s) => s.id === activeStoreId) ?? stores[0] ?? null;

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
    try {
      const { data } = await apiPost<{ store: StoreDTO }>('/stores', {
        name: newStoreName.trim(),
        slug,
        tagline: `${cat.name} storefront`,
        description: `Curated ${sub.name} storefront powered by EasyShop AI.`,
        categoryId: cat.id,
        subcategoryId: sub.id,
        templateId: 'minimal-editorial',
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

  async function handleCreateProduct() {
    if (!activeStoreId || !prodTitle.trim()) return;
    const priceCents = Math.max(100, Math.round((parseFloat(prodPrice) || 29) * 100));
    const slug = `${prodTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    try {
      await apiPost(`/seller/stores/${activeStoreId}/products`, {
        title: prodTitle.trim(),
        slug,
        subtitle: `${prodType} listing`,
        description: `${prodTitle.trim()} available at ${activeStore?.name ?? 'our store'}.`,
        fulfillmentType: prodType,
        categoryId: activeStore?.categoryId || 'other-general',
        subcategoryId: activeStore?.subcategoryId || 'general-store',
        priceCents,
        stockQty: 50,
        status: 'active',
        images: [
          'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
        ],
      });
      setProdTitle('');
      await loadStoreData();
      Alert.alert('Created', 'Product published to store & marketplace.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to add product');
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

  async function openConversation(convId: string) {
    if (!activeStoreId) return;
    const { data } = await apiGet<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>(
      `/seller/stores/${activeStoreId}/chats/${convId}`
    );
    setActiveChat(data);
  }

  async function toggleHandoff(conv: ChatConversationDTO) {
    if (!activeStoreId) return;
    const path =
      conv.mode === 'human'
        ? `/seller/stores/${activeStoreId}/chats/${conv.id}/resume-ai`
        : `/seller/stores/${activeStoreId}/chats/${conv.id}/takeover`;
    await apiPost(path);
    await openConversation(conv.id);
    await loadStoreData();
  }

  async function sendSellerReply(convId: string) {
    if (!activeStoreId || !replyText.trim()) return;
    await apiPost(`/seller/stores/${activeStoreId}/chats/${convId}/reply`, {
      content: replyText.trim(),
    });
    setReplyText('');
    await openConversation(convId);
  }

  async function runSellerAI() {
    if (!activeStoreId || !aiPrompt.trim()) return;
    const prompt = aiPrompt.trim();
    setAiPrompt('');
    setAiBusy(true);
    try {
      const { data } = await apiPost<SellerAIResponse>(`/seller/stores/${activeStoreId}/ai`, {
        message: prompt,
        applyMutations: true,
      });
      setAiLog((prev) => [`You: ${prompt}`, `Seller AI: ${data.reply}`, ...prev]);
      await loadStoreData();
    } catch (err) {
      setAiLog((prev) => [
        `Error: ${err instanceof Error ? err.message : 'Seller AI unavailable'}`,
        ...prev,
      ]);
    } finally {
      setAiBusy(false);
    }
  }

  async function publishDefaultAst() {
    if (!activeStore) return;
    const ast = createDefaultAst({ storeName: activeStore.name, tagline: activeStore.tagline || activeStore.description });
    await apiPut(`/seller/stores/${activeStore.id}/website`, {
      templateId: 'minimal-editorial',
      draftAst: ast,
      publish: true,
    });
    Alert.alert('Published', `Live storefront updated at ${WEB_APP_URL}/store/${activeStore.slug}`);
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
          {(['home', 'products', 'orders', 'chats', 'discounts', 'ai', 'store'] as SellerTab[]).map(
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
            <View style={styles.card}>
              <Text style={styles.title}>{activeStore.name} Overview</Text>
              <Text style={styles.muted}>
                Orders: {orders.length} · Products: {products.length} · Active Chats: {chats.length}
              </Text>
              <Text style={styles.muted}>
                GMV: {formatMoney(overview?.kpis?.totalRevenueCents ?? overview?.revenueCents ?? 0)} · Live Visitors:{' '}
                {overview?.kpis?.liveVisitors ?? overview?.liveVisitors ?? 0}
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
          )}

          {tab === 'products' && (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <Text style={styles.title}>Quick Add Listing</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Product / Service Title"
                  value={prodTitle}
                  onChangeText={setProdTitle}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Price (USD)"
                  keyboardType="decimal-pad"
                  value={prodPrice}
                  onChangeText={setProdPrice}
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
                <PrimaryButton label="Publish Listing" onPress={() => void handleCreateProduct()} />
              </View>
              {products.map((p) => (
                <View key={p.id} style={styles.card}>
                  <Text style={{ fontWeight: '700', fontSize: 14 }}>{p.title}</Text>
                  <Text style={styles.muted}>
                    {formatMoney(p.priceCents)} · {p.fulfillmentType} · Stock {p.stockQty}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {tab === 'orders' && (
            <View style={{ gap: 12 }}>
              {orders.map((o) => (
                <View key={o.id} style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '700' }}>#{o.orderNumber}</Text>
                    <Badge label={o.status} tone="primary" />
                  </View>
                  <Text style={styles.muted}>{formatMoney(o.totalCents)}</Text>
                  {o.status === 'pending' && (
                    <PrimaryButton
                      label="Mark Shipped"
                      variant="outline"
                      onPress={async () => {
                        await apiPatch(`/seller/stores/${activeStore.id}/orders/${o.id}/status`, {
                          status: 'shipped',
                          trackingNumber: `TRK-${Date.now().toString(36).toUpperCase()}`,
                        });
                        await loadStoreData();
                      }}
                    />
                  )}
                </View>
              ))}
              {abandonedCarts.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.title}>Abandoned Carts ({abandonedCarts.length})</Text>
                  {abandonedCarts.map((ac) => (
                    <View key={ac.id} style={styles.subRow}>
                      <Text style={styles.muted}>Cart {ac.id.slice(0, 8)}...</Text>
                      <TouchableOpacity
                        onPress={async () => {
                          await apiPost(
                            `/seller/stores/${activeStore.id}/abandoned-carts/${ac.id}/nudge`
                          );
                          Alert.alert('Nudge Sent', 'Shopper notified.');
                        }}
                      >
                        <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Send Nudge</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === 'chats' && (
            <View style={{ gap: 12 }}>
              {chats.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.card}
                  onPress={() => void openConversation(c.id)}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '700' }}>{c.customerName || 'Customer'}</Text>
                    <Badge
                      label={c.mode}
                      tone={c.mode === 'escalated' ? 'danger' : c.mode === 'human' ? 'success' : 'primary'}
                    />
                  </View>
                  {c.escalatedReason ? (
                    <Text style={styles.muted}>Reason: {c.escalatedReason}</Text>
                  ) : null}
                </TouchableOpacity>
              ))}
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

          {tab === 'ai' && (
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
          )}

          {tab === 'store' && (
            <View style={styles.card}>
              <Text style={styles.title}>Online Storefront &amp; Publish</Text>
              <Text style={styles.muted}>
                Shareable URL: {WEB_APP_URL}/store/{activeStore.slug}
              </Text>
              <PrimaryButton
                label="Publish Storefront AST Now"
                onPress={() => void publishDefaultAst()}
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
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
  shareBtn: {
    marginTop: 4,
    padding: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primarySoft,
  },
  shareTxt: { color: COLORS.primary, fontWeight: '700', fontSize: 12 },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
});
