import type {
  ChatConversationDTO,
  ChatMessageDTO,
  OrderDTO,
  PageBuilderAST,
  ProductDTO,
  SellerAIResponse,
  SellerLeadStatus,
  ShippingProfileDTO,
  StoreAIResponse,
  StoreContentKind,
  StoreDTO,
  StoreWebsiteDTO,
} from '@easyshop/shared';
import { mapShippingProfileRow } from '@easyshop/shared';
import { API_BASE_URL, ApiClientError, apiDelete, apiGet, apiPatch, apiPost, apiPut, withQuery } from './api-client';
import { loadSupabaseClient } from './supabase';
import type { AbandonedItemLine } from './seller-recovery-view';

/** Row-level problem from the S1-A CSV import dry-run/commit report. */
export interface CsvImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface CsvImportReport {
  mode: 'dry-run' | 'commit';
  ok: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: CsvImportRowError[];
  inserted?: number;
  note?: string;
}

/** Envelope `meta` returned by the paginated seller list endpoints (see
 * apps/api seller routes — PRD §5.3-3). Body shapes are unchanged; the cursor
 * rides in `meta` so existing consumers keep working. */
export interface SellerListPageMeta {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

/** One page of a paginated seller list. */
export interface SellerPage<T> {
  items: T[];
  nextCursor: string | null;
}

/** What a "Load more" button in the seller dashboard needs to know. */
export interface LoadMoreHandle {
  available: boolean;
  loading: boolean;
  onLoadMore: () => void;
}

/** Per-item outcome of a bulk product status change (audit S1-B). */
export interface BatchProductStatusItemResult {
  productId: string;
  ok: boolean;
  reason?: 'NOT_FOUND_OR_NOT_OWNED';
}

export interface BatchProductStatusResponse {
  results: BatchProductStatusItemResult[];
  updated: number;
  notFound: number;
}

/** Append newly fetched pages without duplicating rows on page-boundary
 * collisions (keyset cursors make this rare, idempotence makes it free). */
export function mergeUniqueById<T extends { id: string }>(prev: T[], next: T[]): T[] {
  if (next.length === 0) return prev;
  const seen = new Map<string, T>();
  for (const item of prev) seen.set(item.id, item);
  for (const item of next) if (!seen.has(item.id)) seen.set(item.id, item);
  return Array.from(seen.values());
}

/** Meta for the combined customers + leads endpoint (two cursors). */
export interface CustomersLeadsPageMeta {
  limit: number;
  hasMore: boolean;
  customers: { hasMore: boolean; nextCursor: string | null };
  leads: { hasMore: boolean; nextCursor: string | null };
}

export interface CustomersLeadsPage {
  customers: SellerPage<StoreCustomerDTO>;
  leads: SellerPage<LeadSubmissionDTO>;
}

/** Lean low-stock row from GET /seller/stores/:id/low-stock (audit S3-A):
 * one image and the stock number, not the full product DTO. */
export interface LowStockProduct {
  id: string;
  slug: string;
  title: string;
  sku: string | null;
  stockQty: number;
  priceCents: number;
  image: string | null;
  updatedAt: string;
}

export interface LowStockResponse {
  products: LowStockProduct[];
  meta: { threshold: number; count: number };
}

export function formatMoneyCents(cents: number, currency = 'USD'): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

export interface CollectionDTO {
  id: string;
  storeId: string;
  slug: string;
  title: string;
  description: string;
  imageUrl?: string | null;
  image_url?: string | null;
  isPublished?: boolean;
  is_published?: boolean;
  productIds?: string[];
}

export interface StoreReviewDTO {
  id: string;
  rating: number;
  title: string;
  body: string;
  authorName?: string;
  createdAt?: string;
  created_at?: string;
  profiles?: { full_name?: string; avatar_url?: string } | null;
}

export interface StoreContentDTO {
  id: string;
  storeId: string;
  /** ARCH-05: the canonical content-kind enum from @easyshop/shared. */
  kind: StoreContentKind;
  slug: string | null;
  title: string;
  body: string;
  mediaUrl: string | null;
  mimeType: string | null;
  isPublished: boolean;
  createdAt: string;
}

export interface StorefrontPayload {
  store: StoreDTO;
  website: {
    id: string;
    storeId: string;
    templateId: string;
    ast: PageBuilderAST | null;
    draftAst?: PageBuilderAST | null;
    publishedAst?: PageBuilderAST | null;
    publishedAt: string | null;
    version?: number;
  } | null;
  collections: CollectionDTO[];
  products: ProductDTO[];
  reviews: StoreReviewDTO[];
  /** Storefront blog feed for the demo store (migration 2026). Live
   * storefronts fetch posts separately (fetchStorePosts) — this field only
   * carries the demo payload so ?demo=1 renders the same page class. */
  posts?: StorePostDTO[];
  ai?: {
    enabled: boolean;
    personaName: string;
  } | null;
  aiChat?: {
    enabled: boolean;
    personaName: string;
  } | null;
  contents?: StoreContentDTO[];
}

export interface SellerOverviewPayload {
  kpis: {
    revenueCents: number;
    ordersCount: number;
    productsCount: number;
    activeChatsCount: number;
    escalatedChatsCount: number;
    openLeadsCount: number;
    liveVisitorsCount: number;
  };
  checklist: Array<{ id: string; label: string; done: boolean; targetTab: string }>;
  recentOrders: OrderDTO[];
}

export interface ReturnRequestDTO {
  id: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  reason: string;
  status: 'requested' | 'approved' | 'rejected' | 'refunded';
  refundCents: number;
  sellerNote: string | null;
  createdAt: string;
}

export interface QuoteRequestDTO {
  id: string;
  storeId: string;
  productId: string | null;
  productTitle?: string | null;
  customerName: string;
  customerEmail: string;
  quantity: number;
  targetPriceCents: number | null;
  quotedUnitCents: number | null;
  // 'converted' is the terminal quote→order state (migration 2017): the
  // buyer turned the accepted quote into an order.
  status: 'requested' | 'quoted' | 'accepted' | 'converted' | 'declined';
  notes: string;
  sellerResponse: string | null;
  createdAt: string;
}

/** Seller-authored blog/news post (migration 2026, the 09:28Z directive's
 * last core-page class). Plain text by contract: the storefront renders
 * paragraphs, never raw HTML — the API sanitizeText's every field. */
export interface StorePostDTO {
  id: string;
  storeId: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverUrl: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AbandonedCartDTO {
  id: string;
  customerEmail?: string | null;
  customerName?: string | null;
  itemCount: number;
  subtotalCents: number;
  updatedAt: string;
  /** No user_id on the cart — the nudge endpoint cannot notify anyone. */
  isGuest: boolean;
  /** One line per joined cart_item, for the recovery card's item summary. */
  items: AbandonedItemLine[];
}

export interface StoreCustomerDTO {
  id: string;
  fullName: string;
  email: string;
  ordersCount: number;
  lifetimeSpendCents: number;
  lastOrderAt: string | null;
}

export interface LeadSubmissionDTO {
  id: string;
  storeId: string;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  sourcePage: string;
  /** ARCH-05: the canonical seller lead-pipeline enum from @easyshop/shared. */
  status: SellerLeadStatus;
  createdAt: string;
}

export interface DiscountDTO {
  id: string;
  storeId: string;
  code: string;
  description: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderCents: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

/** ARCH-05: the canonical shipping-profile DTO now lives in @easyshop/shared
 *  (packages/shared/src/shipping.ts); re-exported here so the studio DTO
 *  surface stays stable for web consumers. */
export type { ShippingProfileDTO };

export interface StoreAIConfigDTO {
  enabled: boolean;
  personaName: string;
  tone: string;
  systemRules: string;
  faqs: Array<{ question: string; answer: string }>;
  capabilities: {
    checkStock: boolean;
    recommendProducts: boolean;
    checkOrderStatus: boolean;
    prepareCartActions: boolean;
  };
  autoEscalateOnUncertainty: boolean;
}

export interface SellerNotificationDTO {
  id: string;
  title: string;
  body: string;
  kind: string;
  isRead: boolean;
  linkUrl: string | null;
  createdAt: string;
}

export interface AnalyticsPayload {
  liveVisitorsCount: number;
  conversionRatePct: number;
  revenueCents30d: number;
  ordersCount30d: number;
  funnel: {
    pageViews: number;
    productViews: number;
    addToCarts: number;
    checkoutStarts: number;
    ordersCompleted: number;
  };
  chatMetrics: {
    totalConversations: number;
    aiHandled: number;
    humanOrEscalated: number;
  };
  timeseries: Array<{ date: string; revenueCents: number; orders: number }>;
  topProducts: Array<{ productId: string; title: string; unitsSold: number; revenueCents: number }>;
}

type AnyRecord = Record<string, unknown>;

/**
 * Group raw abandoned-cart item rows (cart_items joined with products/carts)
 * into one AbandonedCartDTO per cart. Exported because the seller shell
 * accumulates paginated raw rows and re-groups after each "Load more" —
 * that way a cart whose items span a page boundary is never shown twice.
 *
 * Honest-state rules: isGuest is derived from the cart's user_id (the nudge
 * endpoint can only notify user_id owners, so guests must show as "no
 * account to notify"), and there is deliberately no nudgedAt field — the
 * API records nothing reliable about past nudges, so the UI keeps nudge
 * state as session-local truth instead of inventing a timestamp.
 */
export function groupAbandonedCartRows(rows: AnyRecord[]): AbandonedCartDTO[] {
  const grouped = new Map<string, AbandonedCartDTO>();
  for (const row of rows) {
    const cart = (row.carts && typeof row.carts === 'object' ? row.carts : null) as AnyRecord | null;
    const prod = (row.products && typeof row.products === 'object' ? row.products : null) as AnyRecord | null;
    const prof = (cart?.profiles && typeof cart.profiles === 'object' ? cart.profiles : null) as AnyRecord | null;
    const cartId = String(row.cart_id ?? cart?.id ?? row.id);
    const qty = Number(row.quantity ?? 1);
    const lineCents = Number(prod?.price_cents ?? 0) * qty;
    const title = prod?.title ? String(prod.title) : '';
    const prev = grouped.get(cartId);
    if (prev) {
      prev.itemCount += qty;
      prev.subtotalCents += lineCents;
      if (title) prev.items.push({ title, qty: Number.isFinite(qty) && qty > 0 ? qty : 1 });
    } else {
      grouped.set(cartId, {
        id: cartId,
        customerEmail: prof?.email ? String(prof.email) : null,
        customerName: prof?.full_name ? String(prof.full_name) : null,
        itemCount: qty,
        subtotalCents: lineCents,
        updatedAt: String(row.created_at ?? new Date().toISOString()),
        isGuest: !cart?.user_id,
        items: title ? [{ title, qty: Number.isFinite(qty) && qty > 0 ? qty : 1 }] : [],
      });
    }
  }
  return Array.from(grouped.values());
}

function mapReturnRow(r: AnyRecord): ReturnRequestDTO {
  const ord = (r.orders && typeof r.orders === 'object' ? (r.orders as AnyRecord) : null);
  return {
    id: String(r.id),
    orderId: String(r.orderId ?? r.order_id ?? ''),
    orderNumber: ord?.order_number ? String(ord.order_number) : r.orderNumber ? String(r.orderNumber) : undefined,
    customerId: String(r.customerId ?? r.customer_id ?? ''),
    reason: String(r.reason ?? ''),
    status: (r.status as ReturnRequestDTO['status']) ?? 'requested',
    refundCents: Number(r.refundCents ?? r.refund_cents ?? ord?.total_cents ?? 0),
    sellerNote: (r.sellerNote ?? r.seller_note ?? null) as string | null,
    createdAt: String(r.createdAt ?? r.created_at ?? new Date().toISOString()),
  };
}

function mapQuoteRow(q: AnyRecord): QuoteRequestDTO {
  const prod = q.products && typeof q.products === 'object' ? (q.products as AnyRecord) : null;
  return {
    id: String(q.id),
    storeId: String(q.storeId ?? q.store_id ?? ''),
    productId: (q.productId ?? q.product_id ?? null) as string | null,
    productTitle: prod?.title ? String(prod.title) : (q.productTitle as string | undefined) ?? null,
    customerName: String(q.customerName ?? q.customer_name ?? 'Buyer'),
    customerEmail: String(q.customerEmail ?? q.customer_email ?? ''),
    quantity: Number(q.quantity ?? 1),
    targetPriceCents: q.targetPriceCents !== undefined ? Number(q.targetPriceCents) : q.target_price_cents != null ? Number(q.target_price_cents) : null,
    quotedUnitCents: q.quotedUnitCents !== undefined ? Number(q.quotedUnitCents) : q.quoted_unit_cents != null ? Number(q.quoted_unit_cents) : null,
    status: (q.status as QuoteRequestDTO['status']) ?? 'requested',
    notes: String(q.notes ?? ''),
    sellerResponse: (q.sellerResponse ?? q.seller_response ?? null) as string | null,
    createdAt: String(q.createdAt ?? q.created_at ?? new Date().toISOString()),
  };
}

function mapPostRow(p: AnyRecord): StorePostDTO {
  return {
    id: String(p.id),
    storeId: String(p.storeId ?? p.store_id ?? ''),
    slug: String(p.slug ?? ''),
    title: String(p.title ?? ''),
    excerpt: String(p.excerpt ?? ''),
    body: String(p.body ?? ''),
    coverUrl: (p.coverUrl ?? p.cover_url ?? null) as string | null,
    status: (p.status as StorePostDTO['status']) ?? 'draft',
    publishedAt: (p.publishedAt ?? p.published_at ?? null) as string | null,
    createdAt: String(p.createdAt ?? p.created_at ?? ''),
    updatedAt: String(p.updatedAt ?? p.updated_at ?? ''),
  };
}

function mapLeadRow(l: AnyRecord): LeadSubmissionDTO {
  return {
    id: String(l.id),
    storeId: String(l.storeId ?? l.store_id ?? ''),
    name: String(l.name ?? ''),
    email: String(l.email ?? ''),
    phone: (l.phone ?? null) as string | null,
    subject: String(l.subject ?? 'Storefront Inquiry'),
    message: String(l.message ?? ''),
    sourcePage: String(l.sourcePage ?? l.source_page ?? 'home'),
    status: (l.status as LeadSubmissionDTO['status']) ?? 'new',
    createdAt: String(l.createdAt ?? l.created_at ?? new Date().toISOString()),
  };
}

function mapDiscountRow(d: AnyRecord): DiscountDTO {
  return {
    id: String(d.id),
    storeId: String(d.storeId ?? d.store_id ?? ''),
    code: String(d.code ?? ''),
    description: String(d.description ?? ''),
    type: (d.type as DiscountDTO['type']) ?? 'percentage',
    value: Number(d.value ?? 0),
    minOrderCents: Number(d.minOrderCents ?? d.min_order_cents ?? 0),
    maxUses: d.maxUses != null ? Number(d.maxUses) : d.max_uses != null ? Number(d.max_uses) : null,
    usedCount: Number(d.usedCount ?? d.used_count ?? 0),
    expiresAt: (d.expiresAt ?? d.expires_at ?? null) as string | null,
    isActive: Boolean(d.isActive ?? d.is_active ?? true),
    createdAt: String(d.createdAt ?? d.created_at ?? new Date().toISOString()),
  };
}

function mapContentRow(c: AnyRecord): StoreContentDTO {
  return {
    id: String(c.id),
    storeId: String(c.storeId ?? c.store_id ?? ''),
    kind: (c.kind as StoreContentDTO['kind']) ?? 'announcement',
    slug: (c.slug ?? null) as string | null,
    title: String(c.title ?? ''),
    body: String(c.body ?? ''),
    mediaUrl: (c.mediaUrl ?? c.media_url ?? null) as string | null,
    mimeType: (c.mimeType ?? c.mime_type ?? null) as string | null,
    isPublished: Boolean(c.isPublished ?? c.is_published ?? true),
    createdAt: String(c.createdAt ?? c.created_at ?? new Date().toISOString()),
  };
}

function mapCollectionRow(row: AnyRecord, fallbackProductIds?: string[]): CollectionDTO {
  const rel = Array.isArray(row.collection_products) ? (row.collection_products as AnyRecord[]) : null;
  const relIds = rel
    ? [...rel]
        .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
        .map((r) => String(r.product_id ?? ''))
        .filter(Boolean)
    : undefined;
  return {
    id: String(row.id),
    storeId: String(row.storeId ?? row.store_id ?? ''),
    slug: String(row.slug ?? ''),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    imageUrl: (row.imageUrl ?? row.image_url ?? null) as string | null,
    isPublished: Boolean(row.isPublished ?? row.is_published ?? true),
    productIds: Array.isArray(row.productIds)
      ? (row.productIds as string[])
      : relIds ?? fallbackProductIds ?? [],
  };
}

// Public Storefront & Chat
export async function fetchStorefront(slug: string): Promise<StorefrontPayload> {
  const { data } = await apiGet<StorefrontPayload>(`/stores/${encodeURIComponent(slug)}`);
  return data;
}

/** Public published-posts feed for the storefront blog page (migration
 * 2026). Same keyset envelope as the seller lists; drafts never appear. */
export async function fetchStorePosts(slug: string, cursor?: string): Promise<{ items: StorePostDTO[]; nextCursor: string | null }> {
  const { data, meta } = await apiGet<AnyRecord[], SellerListPageMeta>(
    withQuery(`/stores/${encodeURIComponent(slug)}/posts`, cursor ? { cursor } : undefined)
  );
  return { items: (data ?? []).map(mapPostRow), nextCursor: meta?.nextCursor ?? null };
}

/** One published post by slug; 404 POST_NOT_FOUND for drafts/missing rows —
 * the storefront renders its honest "post not found" state for both. */
export async function fetchStorePost(slug: string, postSlug: string): Promise<StorePostDTO> {
  const { data } = await apiGet<AnyRecord>(
    `/stores/${encodeURIComponent(slug)}/posts/${encodeURIComponent(postSlug)}`
  );
  return mapPostRow(data);
}

/** Minimal order-tracking view for the storefront track page. Deliberately
 * narrow: status, payment state, tracking number, item titles/totals and the
 * status-event timeline — no shipping address, notes, phone or customer
 * identity (a tracking page does not need them, so it must not carry them). */
export interface StoreTrackOrderItem {
  title: string;
  variantTitle: string | null;
  quantity: number;
  lineTotalCents: number;
  fulfillmentType: string;
}

export interface StoreTrackOrderEvent {
  toStatus: string;
  note: string;
  createdAt: string;
}

export interface StoreTrackOrder {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  trackingNumber: string | null;
  placedAt: string;
  totalCents: number;
  items: StoreTrackOrderItem[];
  timeline: StoreTrackOrderEvent[];
}

/** Guest order tracking lookup (order number + billing email pair). Every
 * miss is the SAME constant 404 ORDER_NOT_FOUND — there is no oracle to
 * probe. The order-lookup brake (10/min/IP) caps pair-guessing server-side. */
export async function lookupStoreOrder(
  slug: string,
  orderNumber: string,
  email: string
): Promise<StoreTrackOrder> {
  const { data } = await apiPost<{ order: StoreTrackOrder }>(
    `/stores/${encodeURIComponent(slug)}/orders/lookup`,
    { orderNumber, email }
  );
  return data.order;
}

export async function submitStoreLead(
  slug: string,
  payload: {
    name: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    sourcePage: string;
  }
) {
  const { data } = await apiPost<AnyRecord>(`/stores/${encodeURIComponent(slug)}/leads`, payload);
  return mapLeadRow(data);
}

// trackStorefrontEvent moved to ./storefront-analytics (web bundle hygiene:
// storefront routes must not import the seller API module just to POST one
// event). Re-exported so existing callers keep compiling.
export { trackStorefrontEvent } from './storefront-analytics';

export async function fetchCustomerStoreChat(storeId: string): Promise<{
  conversation: ChatConversationDTO;
  messages: ChatMessageDTO[];
}> {
  const { data } = await apiGet<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>(
    `/stores/${encodeURIComponent(storeId)}/chat`
  );
  return data;
}

export async function sendCustomerStoreChatMessage(
  storeId: string,
  payload: { content: string; requestHuman?: boolean }
): Promise<{
  conversation: ChatConversationDTO;
  messages?: ChatMessageDTO[];
  userMessage?: ChatMessageDTO | null;
  assistantMessage?: ChatMessageDTO | null;
  escalated?: boolean;
  /** Present only on AI-answer turns; reply is always non-empty there. */
  aiResult?: StoreAIResponse;
}> {
  const { data } = await apiPost<{
    conversation: ChatConversationDTO;
    messages?: ChatMessageDTO[];
    userMessage?: ChatMessageDTO | null;
    assistantMessage?: ChatMessageDTO | null;
    escalated?: boolean;
    aiResult?: StoreAIResponse;
  }>(
    `/stores/${encodeURIComponent(storeId)}/chat/messages`,
    { content: payload.content, requestHuman: Boolean(payload.requestHuman) }
  );
  return data;
}

// Supabase Storage Upload (store-assets | product-media)
export async function uploadMediaAsset(
  bucket: 'store-assets' | 'product-media',
  storeId: string,
  file: File
): Promise<string> {
  const supabase = await loadSupabaseClient();
  const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'png';
  const safePath = `${storeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(safePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'image/png',
  });
  if (error) {
    throw new Error(error.message || 'Storage upload failed');
  }
  const { data } = supabase.storage.from(bucket).getPublicUrl(safePath);
  return data.publicUrl;
}

// Seller Dashboard & Visual Editor Endpoints
export const sellerApi = {
  async listStores(): Promise<StoreDTO[]> {
    const { data } = await apiGet<StoreDTO[]>('/seller/stores');
    return data;
  },

  async createStore(payload: {
    name: string;
    slug: string;
    tagline: string;
    description: string;
    categoryId: string;
    subcategoryId: string;
    templateId: string;
    currency: string;
    logoUrl?: string;
    coverUrl?: string;
  }): Promise<{ store: StoreDTO; website?: StoreWebsiteDTO }> {
    const { data } = await apiPost<{ store: StoreDTO; website?: StoreWebsiteDTO }>('/stores', payload);
    return data;
  },

  async updateStore(
    storeId: string,
    payload: Partial<{
      name: string;
      tagline: string;
      description: string;
      categoryId: string;
      subcategoryId: string;
      logoUrl: string;
      coverUrl: string;
      currency: string;
      seoTitle: string;
      seoDescription: string;
      ogImageUrl: string;
      /** null clears the channel (the storefront button disappears). */
      whatsappPhone: string | null;
      /** null clears the channel (the storefront button disappears). */
      messengerUsername: string | null;
      /** Business info block (owner directive 09:28Z slice): null clears the
       * field — the footer section disappears with it. */
      addressText: string | null;
      phone: string | null;
      openingHours: { day: number; closed: boolean; open?: string | null; close?: string | null }[] | null;
      socialLinks: { platform: string; url: string }[] | null;
      /** Map coordinates (migration 2024): null clears; both must be sent together. */
      addressLat: number | null;
      addressLng: number | null;
    }>
  ): Promise<StoreDTO> {
    const { data } = await apiPatch<StoreDTO>(`/seller/stores/${storeId}`, payload);
    return data;
  },

  /**
   * Close (archive) a store: products become archived and the store moves to
   * draft — hidden from the marketplace directory. NOTE (backend gap, reported
   * to GLM_7): UpdateStoreSchema has no `status` field, so there is currently
   * no self-serve reopen path; the seller must be told this before closing.
   */
  async closeStore(storeId: string): Promise<{ store: StoreDTO; archived: boolean }> {
    const { data } = await apiDelete<{ store: StoreDTO; archived: boolean }>(`/seller/stores/${storeId}`);
    return data;
  },

  async getOverview(storeId: string): Promise<SellerOverviewPayload> {
    const { data } = await apiGet<AnyRecord>(`/seller/stores/${storeId}/overview`);
    const rawKpis = (data.kpis ?? {}) as AnyRecord;
    const rawChecklist = (data.setupChecklist ?? {}) as AnyRecord;
    const checklist = Array.isArray(data.checklist)
      ? (data.checklist as SellerOverviewPayload['checklist'])
      : [
          { id: 'chk-prod', label: 'Publish first product listing', done: Boolean(rawChecklist.hasProducts), targetTab: 'products' },
          { id: 'chk-brand', label: 'Add storefront logo & cover art', done: Boolean(rawChecklist.hasBranding), targetTab: 'growth' },
          { id: 'chk-pub', label: 'Customize & publish storefront', done: Boolean(rawChecklist.hasPublishedWebsite), targetTab: 'online-store' },
          { id: 'chk-ai', label: 'Tune Store AI persona & escalation', done: true, targetTab: 'agentic' },
        ];

    return {
      kpis: {
        revenueCents: Number(rawKpis.revenueCents ?? rawKpis.totalRevenueCents ?? 0),
        ordersCount: Number(rawKpis.ordersCount ?? 0),
        productsCount: Number(rawKpis.productsCount ?? rawKpis.activeProductsCount ?? 0),
        activeChatsCount: Number(rawKpis.activeChatsCount ?? rawKpis.escalatedChatsCount ?? 0),
        escalatedChatsCount: Number(rawKpis.escalatedChatsCount ?? 0),
        openLeadsCount: Number(rawKpis.openLeadsCount ?? rawKpis.newLeadsCount ?? 0),
        liveVisitorsCount: Number(rawKpis.liveVisitorsCount ?? rawKpis.liveVisitors ?? 0),
      },
      checklist,
      recentOrders: Array.isArray(data.recentOrders) ? (data.recentOrders as OrderDTO[]) : [],
    };
  },

  async getWebsite(storeId: string): Promise<StoreWebsiteDTO> {
    const { data } = await apiGet<StoreWebsiteDTO>(`/seller/stores/${storeId}/website`);
    return data;
  },

  async saveWebsite(
    storeId: string,
    payload: { templateId?: string; draftAst: PageBuilderAST; publish: boolean }
  ): Promise<StoreWebsiteDTO> {
    const { data } = await apiPut<StoreWebsiteDTO>(`/seller/stores/${storeId}/website`, payload);
    return data;
  },

  async listProducts(storeId: string): Promise<ProductDTO[]> {
    const page = await this.listProductsPage(storeId);
    return page.items;
  },

  /** First page (or `cursor` continuation) of the paginated products list. */
  async listProductsPage(storeId: string, cursor?: string): Promise<SellerPage<ProductDTO>> {
    const { data, meta } = await apiGet<ProductDTO[], SellerListPageMeta>(
      withQuery(`/seller/stores/${storeId}/products`, cursor ? { cursor } : undefined)
    );
    return { items: data ?? [], nextCursor: meta?.nextCursor ?? null };
  },

  async createProduct(storeId: string, payload: Record<string, unknown>): Promise<ProductDTO> {
    const { data } = await apiPost<ProductDTO>(`/seller/stores/${storeId}/products`, payload);
    return data;
  },

  async updateProduct(
    storeId: string,
    productId: string,
    payload: Record<string, unknown>
  ): Promise<ProductDTO> {
    const { data } = await apiPatch<ProductDTO>(`/seller/stores/${storeId}/products/${productId}`, payload);
    return data;
  },

  /** Archive-first safe delete (G0-GLM3-P2): default archives the product;
   * `purge` permanently removes an already-archived product. */
  async deleteProduct(storeId: string, productId: string, opts?: { purge?: boolean }): Promise<void> {
    await apiDelete(
      withQuery(`/seller/stores/${storeId}/products/${productId}`, opts?.purge ? { purge: true } : undefined)
    );
  },

  /** Bulk product status change (audit S1-B). Returns a per-item report;
   * ids not owned by this store come back with ok:false and are never touched. */
  async batchProductStatus(
    storeId: string,
    productIds: string[],
    action: 'activate' | 'archive' | 'draft'
  ): Promise<BatchProductStatusResponse> {
    const { data } = await apiPost<BatchProductStatusResponse>(
      `/seller/stores/${storeId}/products/batch-status`,
      { productIds, action }
    );
    return data;
  },

  /** Restore an archived product to active. */
  async restoreProduct(storeId: string, productId: string): Promise<ProductDTO> {
    return this.updateProduct(storeId, productId, { status: 'active' });
  },

  /**
   * S1-A CSV import. mode='dry-run' validates only and returns the
   * row-level report; mode='commit' inserts all rows in one transaction
   * (all-or-nothing — the API refuses to half-import).
   */
  async importProductsCsv(storeId: string, csv: string, mode: 'dry-run' | 'commit'): Promise<CsvImportReport> {
    const { data } = await apiPost<CsvImportReport>(`/seller/stores/${storeId}/products/import`, { csv, mode });
    return data;
  },

  /**
   * S1-A CSV export. Returns the raw CSV document (text/csv, NOT the JSON
   * envelope), so it must fetch with the seller session token directly and
   * hand back the blob the UI can download.
   */
  async exportProductsCsv(storeId: string): Promise<Blob> {
    const supabase = await loadSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const headers = new Headers();
    if (session?.access_token) {
      headers.set('Authorization', `Bearer ${session.access_token}`);
    }
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/api/v1/seller/stores/${storeId}/products/export.csv`, { headers });
    } catch {
      throw new ApiClientError('NETWORK_ERROR', 'Network error while exporting the CSV.', 0);
    }
    if (!res.ok) {
      throw new ApiClientError('EXPORT_FAILED', `CSV export failed (HTTP ${res.status}).`, res.status);
    }
    return res.blob();
  },

  /**
   * S3-A low-stock restock list: tracked-inventory ACTIVE products at or
   * below `threshold` (default 5, capped 50), emptiest first. The count in
   * `meta` is the honest badge number — computed by the server over the
   * whole store, not just the loaded pages.
   */
  async lowStockProducts(storeId: string, threshold = 5, limit = 20): Promise<LowStockResponse> {
    const { data } = await apiGet<LowStockResponse>(
      withQuery(`/seller/stores/${storeId}/low-stock`, { threshold, limit })
    );
    return data;
  },

  async listCollections(storeId: string): Promise<CollectionDTO[]> {
    const { data } = await apiGet<AnyRecord[]>(`/seller/stores/${storeId}/collections`);
    return (data ?? []).map((row) => mapCollectionRow(row));
  },

  async createCollection(storeId: string, payload: Record<string, unknown>): Promise<CollectionDTO> {
    const { data } = await apiPost<AnyRecord>(`/seller/stores/${storeId}/collections`, payload);
    const ids = Array.isArray(payload.productIds) ? (payload.productIds as string[]) : [];
    return mapCollectionRow(data, ids);
  },

  async updateCollection(
    storeId: string,
    collectionId: string,
    payload: Record<string, unknown>
  ): Promise<CollectionDTO> {
    const { data } = await apiPatch<AnyRecord>(
      `/seller/stores/${storeId}/collections/${collectionId}`,
      payload
    );
    const ids = Array.isArray(payload.productIds) ? (payload.productIds as string[]) : undefined;
    return mapCollectionRow(data, ids);
  },

  async deleteCollection(storeId: string, collectionId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/collections/${collectionId}`);
  },

  async listOrders(storeId: string): Promise<OrderDTO[]> {
    const page = await this.listOrdersPage(storeId);
    return page.items;
  },

  /** First page (or `cursor` continuation) of the paginated orders list. */
  async listOrdersPage(storeId: string, cursor?: string): Promise<SellerPage<OrderDTO>> {
    const { data, meta } = await apiGet<OrderDTO[], SellerListPageMeta>(
      withQuery(`/seller/stores/${storeId}/orders`, cursor ? { cursor } : undefined)
    );
    return { items: data ?? [], nextCursor: meta?.nextCursor ?? null };
  },

  async updateOrderStatus(
    storeId: string,
    orderId: string,
    payload: { status: OrderDTO['status']; trackingNumber?: string }
  ): Promise<OrderDTO> {
    const { data } = await apiPatch<OrderDTO>(`/seller/stores/${storeId}/orders/${orderId}/status`, payload);
    return data;
  },

  async listReturns(storeId: string): Promise<ReturnRequestDTO[]> {
    const { data } = await apiGet<AnyRecord[]>(`/seller/stores/${storeId}/returns`);
    return (data ?? []).map(mapReturnRow);
  },

  async resolveReturn(
    storeId: string,
    returnId: string,
    payload: { status: 'approved' | 'rejected' | 'refunded'; sellerNote?: string }
  ): Promise<ReturnRequestDTO> {
    const { data } = await apiPatch<AnyRecord>(
      `/seller/stores/${storeId}/returns/${returnId}`,
      payload
    );
    return mapReturnRow(data);
  },

  async listQuotes(storeId: string): Promise<QuoteRequestDTO[]> {
    const page = await this.listQuotesPage(storeId);
    return page.items;
  },

  /** First page (or `cursor` continuation) of the paginated seller quotes
   * list — same keyset envelope as products/orders/abandoned-carts. */
  async listQuotesPage(storeId: string, cursor?: string): Promise<SellerPage<QuoteRequestDTO>> {
    const { data, meta } = await apiGet<AnyRecord[], SellerListPageMeta>(
      withQuery(`/seller/stores/${storeId}/quotes`, cursor ? { cursor } : undefined)
    );
    return { items: (data ?? []).map(mapQuoteRow), nextCursor: meta?.nextCursor ?? null };
  },

  async respondQuote(
    storeId: string,
    quoteId: string,
    // 'accepted' is the buyer's action (#440), never the seller's — the
    // server schema rejects it and the UI never offers it.
    payload: { status: 'quoted' | 'declined'; quotedUnitCents?: number; sellerResponse?: string }
  ): Promise<QuoteRequestDTO> {
    const { data } = await apiPatch<AnyRecord>(`/seller/stores/${storeId}/quotes/${quoteId}`, payload);
    return mapQuoteRow(data);
  },

  async listPosts(storeId: string): Promise<StorePostDTO[]> {
    const page = await this.listPostsPage(storeId);
    return page.items;
  },

  /** First page (or `cursor` continuation) of the paginated seller posts
   * list — same keyset envelope as products/orders/quotes (#448 pattern). */
  async listPostsPage(storeId: string, cursor?: string): Promise<SellerPage<StorePostDTO>> {
    const { data, meta } = await apiGet<AnyRecord[], SellerListPageMeta>(
      withQuery(`/seller/stores/${storeId}/posts`, cursor ? { cursor } : undefined)
    );
    return { items: (data ?? []).map(mapPostRow), nextCursor: meta?.nextCursor ?? null };
  },

  async createPost(
    storeId: string,
    payload: { title: string; slug?: string; excerpt?: string; body: string; coverUrl?: string; status?: 'draft' | 'published' }
  ): Promise<StorePostDTO> {
    const { data } = await apiPost<AnyRecord>(`/seller/stores/${storeId}/posts`, payload);
    return mapPostRow(data);
  },

  async updatePost(
    storeId: string,
    postId: string,
    payload: Partial<{ title: string; slug: string; excerpt: string | null; body: string; coverUrl: string | null; status: 'draft' | 'published' }>
  ): Promise<StorePostDTO> {
    const { data } = await apiPatch<AnyRecord>(`/seller/stores/${storeId}/posts/${postId}`, payload);
    return mapPostRow(data);
  },

  async deletePost(storeId: string, postId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/posts/${postId}`);
  },

  async listAbandonedCarts(storeId: string): Promise<AbandonedCartDTO[]> {
    const page = await this.listAbandonedCartsPage(storeId);
    return groupAbandonedCartRows(page.items);
  },

  /** Raw abandoned-cart item rows are paginated server-side; the shell keeps
   * accumulating rows and re-groups so a cart split across a page boundary
   * never renders twice. */
  async listAbandonedCartsPage(storeId: string, cursor?: string): Promise<SellerPage<AnyRecord>> {
    const { data, meta } = await apiGet<AnyRecord[], SellerListPageMeta>(
      withQuery(`/seller/stores/${storeId}/abandoned-carts`, cursor ? { cursor } : undefined)
    );
    return { items: data ?? [], nextCursor: meta?.nextCursor ?? null };
  },

  async nudgeAbandonedCart(storeId: string, cartId: string): Promise<{ sent: boolean }> {
    await apiPost(`/seller/stores/${storeId}/abandoned-carts/${cartId}/nudge`, {
      message: 'Items in your cart are ready for quick checkout.',
    });
    return { sent: true };
  },

  async getCustomersAndLeads(storeId: string): Promise<{
    customers: StoreCustomerDTO[];
    leads: LeadSubmissionDTO[];
  }> {
    const page = await this.getCustomersAndLeadsPage(storeId);
    return { customers: page.customers.items, leads: page.leads.items };
  },

  /** Paginated customers + leads (independent cursors per sub-list). */
  async getCustomersAndLeadsPage(
    storeId: string,
    cursors?: { customersCursor?: string; leadsCursor?: string }
  ): Promise<CustomersLeadsPage> {
    const { data, meta } = await apiGet<
      { customers: AnyRecord[]; leads: AnyRecord[] },
      CustomersLeadsPageMeta
    >(
      withQuery(`/seller/stores/${storeId}/customers`, {
        customersCursor: cursors?.customersCursor,
        leadsCursor: cursors?.leadsCursor,
      })
    );
    return {
      customers: {
        items: (data?.customers ?? []).map((c) => ({
          id: String(c.id ?? c.customerId ?? ''),
          fullName: String(c.fullName ?? 'Customer'),
          email: String(c.email ?? ''),
          ordersCount: Number(c.ordersCount ?? 0),
          lifetimeSpendCents: Number(c.lifetimeSpendCents ?? 0),
          lastOrderAt: (c.lastOrderAt ?? null) as string | null,
        })),
        nextCursor: meta?.customers?.nextCursor ?? null,
      },
      leads: {
        items: (data?.leads ?? []).map(mapLeadRow),
        nextCursor: meta?.leads?.nextCursor ?? null,
      },
    };
  },

  async updateLeadStatus(
    storeId: string,
    leadId: string,
    status: 'new' | 'contacted' | 'converted' | 'archived'
  ): Promise<LeadSubmissionDTO> {
    const { data } = await apiPatch<AnyRecord>(`/seller/stores/${storeId}/leads/${leadId}`, {
      status,
    });
    return mapLeadRow(data);
  },

  async listChats(storeId: string): Promise<ChatConversationDTO[]> {
    const { data } = await apiGet<ChatConversationDTO[]>(`/seller/stores/${storeId}/chats`);
    return data;
  },

  async getChatMessages(
    storeId: string,
    conversationId: string
  ): Promise<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }> {
    const { data } = await apiGet<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>(
      `/seller/stores/${storeId}/chats/${conversationId}`
    );
    return data;
  },

  async takeoverChat(storeId: string, conversationId: string): Promise<ChatConversationDTO> {
    const { data } = await apiPost<ChatConversationDTO>(
      `/seller/stores/${storeId}/chats/${conversationId}/takeover`,
      {}
    );
    return data;
  },

  async resumeChatAi(storeId: string, conversationId: string): Promise<ChatConversationDTO> {
    const { data } = await apiPost<ChatConversationDTO>(
      `/seller/stores/${storeId}/chats/${conversationId}/resume-ai`,
      {}
    );
    return data;
  },

  async replyChat(storeId: string, conversationId: string, content: string): Promise<ChatMessageDTO> {
    const { data } = await apiPost<ChatMessageDTO>(
      `/seller/stores/${storeId}/chats/${conversationId}/reply`,
      { content }
    );
    return data;
  },

  async listDiscounts(storeId: string): Promise<DiscountDTO[]> {
    const { data } = await apiGet<AnyRecord[]>(`/seller/stores/${storeId}/discounts`);
    return (data ?? []).map(mapDiscountRow);
  },

  async createDiscount(storeId: string, payload: Record<string, unknown>): Promise<DiscountDTO> {
    const { data } = await apiPost<AnyRecord>(`/seller/stores/${storeId}/discounts`, payload);
    return mapDiscountRow(data);
  },

  async updateDiscount(
    storeId: string,
    discountId: string,
    payload: Record<string, unknown>
  ): Promise<DiscountDTO> {
    const { data } = await apiPatch<AnyRecord>(
      `/seller/stores/${storeId}/discounts/${discountId}`,
      payload
    );
    return mapDiscountRow(data);
  },

  async deleteDiscount(storeId: string, discountId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/discounts/${discountId}`);
  },

  async getShipping(storeId: string): Promise<ShippingProfileDTO> {
    const { data } = await apiGet<AnyRecord | AnyRecord[]>(`/seller/stores/${storeId}/shipping`);
    // ARCH-05: the canonical mapper handles array / single-row / nothing.
    return mapShippingProfileRow(data);
  },

  async upsertShipping(storeId: string, payload: ShippingProfileDTO): Promise<ShippingProfileDTO> {
    const { data } = await apiPut<AnyRecord>(`/seller/stores/${storeId}/shipping`, payload);
    return mapShippingProfileRow(data);
  },

  async listContents(storeId: string): Promise<StoreContentDTO[]> {
    const { data } = await apiGet<AnyRecord[]>(`/seller/stores/${storeId}/contents`);
    return (data ?? []).map(mapContentRow);
  },

  async createContent(storeId: string, payload: Record<string, unknown>): Promise<StoreContentDTO> {
    const { data } = await apiPost<AnyRecord>(`/seller/stores/${storeId}/contents`, payload);
    return mapContentRow(data);
  },

  async deleteContent(storeId: string, contentId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/contents/${contentId}`);
  },

  async getAiConfig(storeId: string): Promise<StoreAIConfigDTO> {
    const { data } = await apiGet<AnyRecord>(`/seller/stores/${storeId}/ai-config`);
    const caps = (data.capabilities && typeof data.capabilities === 'object' ? data.capabilities : {}) as AnyRecord;
    return {
      enabled: Boolean(data.enabled ?? true),
      personaName: String(data.personaName ?? data.persona_name ?? 'Store AI Concierge'),
      tone: String(data.tone ?? 'warm, helpful, concise'),
      systemRules: String(data.systemRules ?? data.system_rules ?? ''),
      faqs: Array.isArray(data.faqs) ? (data.faqs as Array<{ question: string; answer: string }>) : [],
      capabilities: {
        checkStock: Boolean(caps.checkStock ?? true),
        recommendProducts: Boolean(caps.recommendProducts ?? true),
        checkOrderStatus: Boolean(caps.checkOrderStatus ?? true),
        prepareCartActions: Boolean(caps.prepareCartActions ?? true),
      },
      autoEscalateOnUncertainty: Boolean(
        data.autoEscalateOnUncertainty ?? data.auto_escalate_on_uncertainty ?? true
      ),
    };
  },

  async updateAiConfig(storeId: string, payload: Partial<StoreAIConfigDTO>): Promise<StoreAIConfigDTO> {
    const { data } = await apiPut<AnyRecord>(`/seller/stores/${storeId}/ai-config`, payload);
    const caps = (data.capabilities && typeof data.capabilities === 'object' ? data.capabilities : {}) as AnyRecord;
    return {
      enabled: Boolean(data.enabled ?? true),
      personaName: String(data.personaName ?? data.persona_name ?? 'Store AI Concierge'),
      tone: String(data.tone ?? 'warm, helpful, concise'),
      systemRules: String(data.systemRules ?? data.system_rules ?? ''),
      faqs: Array.isArray(data.faqs) ? (data.faqs as Array<{ question: string; answer: string }>) : [],
      capabilities: {
        checkStock: Boolean(caps.checkStock ?? true),
        recommendProducts: Boolean(caps.recommendProducts ?? true),
        checkOrderStatus: Boolean(caps.checkOrderStatus ?? true),
        prepareCartActions: Boolean(caps.prepareCartActions ?? true),
      },
      autoEscalateOnUncertainty: Boolean(
        data.autoEscalateOnUncertainty ?? data.auto_escalate_on_uncertainty ?? true
      ),
    };
  },

  async runSellerAi(
    storeId: string,
    payload: {
      message: string;
      applyMutations?: boolean;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    }
  ): Promise<SellerAIResponse> {
    const { data } = await apiPost<SellerAIResponse>(`/seller/stores/${storeId}/ai`, {
      applyMutations: true,
      ...payload,
    });
    return data;
  },

  async getAnalytics(storeId: string): Promise<AnalyticsPayload> {
    const { data } = await apiGet<AnyRecord>(`/seller/stores/${storeId}/analytics`);
    const rawTs = Array.isArray(data.revenueTimeseries)
      ? (data.revenueTimeseries as AnyRecord[])
      : Array.isArray(data.timeseries)
        ? (data.timeseries as AnyRecord[])
        : [];
    const timeseries = rawTs.map((pt) => ({
      date: String(pt.date ?? ''),
      revenueCents: Number(pt.revenueCents ?? 0),
      orders: Number(pt.orders ?? pt.ordersCount ?? 0),
    }));
    const rawFunnel = (data.funnel ?? {}) as AnyRecord;
    const rawChat = (data.chatMetrics ?? {}) as AnyRecord;
    const rawTop = Array.isArray(data.topProducts) ? (data.topProducts as AnyRecord[]) : [];
    const pageViews = Number(rawFunnel.pageViews ?? 0);
    const ordersCompleted = Number(rawFunnel.ordersCompleted ?? rawFunnel.completedOrders ?? 0);
    const totalRev = timeseries.reduce((s, x) => s + x.revenueCents, 0);
    const totalOrd = timeseries.reduce((s, x) => s + x.orders, 0);

    return {
      liveVisitorsCount: Number(data.liveVisitorsCount ?? data.liveVisitors ?? 0),
      conversionRatePct:
        data.conversionRatePct != null
          ? Number(data.conversionRatePct)
          : pageViews > 0
            ? (ordersCompleted / pageViews) * 100
            : 0,
      revenueCents30d: Number(data.revenueCents30d ?? totalRev),
      ordersCount30d: Number(data.ordersCount30d ?? totalOrd),
      funnel: {
        pageViews,
        productViews: Number(rawFunnel.productViews ?? 0),
        addToCarts: Number(rawFunnel.addToCarts ?? 0),
        checkoutStarts: Number(rawFunnel.checkoutStarts ?? 0),
        ordersCompleted,
      },
      chatMetrics: {
        totalConversations: Number(rawChat.totalConversations ?? 0),
        aiHandled: Number(rawChat.aiHandled ?? 0),
        humanOrEscalated: Number(rawChat.humanOrEscalated ?? 0),
      },
      timeseries,
      topProducts: rawTop.map((p) => ({
        productId: String(p.productId ?? p.id ?? ''),
        title: String(p.title ?? 'Product'),
        unitsSold: Number(p.unitsSold ?? p.salesCount ?? 0),
        revenueCents:
          p.revenueCents != null
            ? Number(p.revenueCents)
            : Number(p.priceCents ?? 0) * Number(p.salesCount ?? 0),
      })),
    };
  },

  async listNotifications(): Promise<SellerNotificationDTO[]> {
    const { data } = await apiGet<AnyRecord[]>('/notifications');
    return (data ?? []).map((n) => ({
      id: String(n.id),
      title: String(n.title ?? ''),
      body: String(n.body ?? ''),
      kind: String(n.type ?? n.kind ?? 'system'),
      isRead: Boolean(n.isRead ?? n.is_read ?? false),
      linkUrl: (n.link ?? n.linkUrl ?? null) as string | null,
      createdAt: String(n.createdAt ?? n.created_at ?? new Date().toISOString()),
    }));
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiPost(`/notifications/${id}/read`, {});
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiPost('/notifications/read-all', {});
  },
};
