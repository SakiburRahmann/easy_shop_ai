import type {
  ChatConversationDTO,
  ChatMessageDTO,
  OrderDTO,
  PageBuilderAST,
  ProductDTO,
  SellerAIResponse,
  StoreDTO,
  StoreWebsiteDTO,
} from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './api-client';
import { getSupabaseClient } from './supabase';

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
  kind: 'media' | 'announcement' | 'policy' | 'page';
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
  ai: {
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
  status: 'requested' | 'quoted' | 'accepted' | 'declined';
  notes: string;
  sellerResponse: string | null;
  createdAt: string;
}

export interface AbandonedCartDTO {
  id: string;
  customerEmail?: string | null;
  customerName?: string | null;
  itemCount: number;
  subtotalCents: number;
  updatedAt: string;
  nudgedAt?: string | null;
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
  status: 'new' | 'replied' | 'archived';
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

export interface ShippingProfileDTO {
  id?: string;
  storeId?: string;
  name: string;
  region: string;
  flatRateCents: number;
  freeShippingThresholdCents: number | null;
  localPickupEnabled: boolean;
  estimatedDays: string;
  taxRateBps: number;
}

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
  timeseries: Array<{ date: string; revenueCents: number; orders: number }>;
  topProducts: Array<{ productId: string; title: string; unitsSold: number; revenueCents: number }>;
}

// Public Storefront & Chat
export async function fetchStorefront(slug: string): Promise<StorefrontPayload> {
  const { data } = await apiGet<StorefrontPayload>(`/stores/${encodeURIComponent(slug)}`);
  return data;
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
  const { data } = await apiPost<LeadSubmissionDTO>(`/stores/${encodeURIComponent(slug)}/leads`, payload);
  return data;
}

export async function trackStorefrontEvent(payload: {
  storeId: string;
  productId?: string;
  eventType: 'page_view' | 'product_view' | 'add_to_cart' | 'checkout_start';
  path?: string;
}) {
  try {
    await apiPost('/analytics/events', payload);
  } catch {
    // Analytics beacon is non-blocking
  }
}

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
  messages: ChatMessageDTO[];
}> {
  const { data } = await apiPost<{ conversation: ChatConversationDTO; messages: ChatMessageDTO[] }>(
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
  const supabase = getSupabaseClient();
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
    }>
  ): Promise<StoreDTO> {
    const { data } = await apiPatch<StoreDTO>(`/seller/stores/${storeId}`, payload);
    return data;
  },

  async getOverview(storeId: string): Promise<SellerOverviewPayload> {
    const { data } = await apiGet<SellerOverviewPayload>(`/seller/stores/${storeId}/overview`);
    return data;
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

  // Products & Collections
  async listProducts(storeId: string): Promise<ProductDTO[]> {
    const { data } = await apiGet<ProductDTO[]>(`/seller/stores/${storeId}/products`);
    return data;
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

  async deleteProduct(storeId: string, productId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/products/${productId}`);
  },

  async listCollections(storeId: string): Promise<CollectionDTO[]> {
    const { data } = await apiGet<CollectionDTO[]>(`/seller/stores/${storeId}/collections`);
    return data;
  },

  async createCollection(storeId: string, payload: Record<string, unknown>): Promise<CollectionDTO> {
    const { data } = await apiPost<CollectionDTO>(`/seller/stores/${storeId}/collections`, payload);
    return data;
  },

  async updateCollection(
    storeId: string,
    collectionId: string,
    payload: Record<string, unknown>
  ): Promise<CollectionDTO> {
    const { data } = await apiPatch<CollectionDTO>(
      `/seller/stores/${storeId}/collections/${collectionId}`,
      payload
    );
    return data;
  },

  async deleteCollection(storeId: string, collectionId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/collections/${collectionId}`);
  },

  // Orders, Returns, Quotes, Abandoned Carts
  async listOrders(storeId: string): Promise<OrderDTO[]> {
    const { data } = await apiGet<OrderDTO[]>(`/seller/stores/${storeId}/orders`);
    return data;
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
    const { data } = await apiGet<ReturnRequestDTO[]>(`/seller/stores/${storeId}/returns`);
    return data;
  },

  async resolveReturn(
    storeId: string,
    returnId: string,
    payload: { status: 'approved' | 'rejected' | 'refunded'; sellerNote?: string }
  ): Promise<ReturnRequestDTO> {
    const { data } = await apiPatch<ReturnRequestDTO>(
      `/seller/stores/${storeId}/returns/${returnId}`,
      payload
    );
    return data;
  },

  async listQuotes(storeId: string): Promise<QuoteRequestDTO[]> {
    const { data } = await apiGet<QuoteRequestDTO[]>(`/seller/stores/${storeId}/quotes`);
    return data;
  },

  async respondQuote(
    storeId: string,
    quoteId: string,
    payload: { status: 'quoted' | 'accepted' | 'declined'; quotedUnitCents?: number; sellerResponse?: string }
  ): Promise<QuoteRequestDTO> {
    const { data } = await apiPatch<QuoteRequestDTO>(`/seller/stores/${storeId}/quotes/${quoteId}`, payload);
    return data;
  },

  async listAbandonedCarts(storeId: string): Promise<AbandonedCartDTO[]> {
    const { data } = await apiGet<AbandonedCartDTO[]>(`/seller/stores/${storeId}/abandoned-carts`);
    return data;
  },

  async nudgeAbandonedCart(storeId: string, cartId: string): Promise<{ sent: boolean }> {
    const { data } = await apiPost<{ sent: boolean }>(
      `/seller/stores/${storeId}/abandoned-carts/${cartId}/nudge`,
      {}
    );
    return data;
  },

  // Customers & Leads
  async getCustomersAndLeads(storeId: string): Promise<{
    customers: StoreCustomerDTO[];
    leads: LeadSubmissionDTO[];
  }> {
    const { data } = await apiGet<{ customers: StoreCustomerDTO[]; leads: LeadSubmissionDTO[] }>(
      `/seller/stores/${storeId}/customers`
    );
    return data;
  },

  async updateLeadStatus(
    storeId: string,
    leadId: string,
    status: 'new' | 'replied' | 'archived'
  ): Promise<LeadSubmissionDTO> {
    const { data } = await apiPatch<LeadSubmissionDTO>(`/seller/stores/${storeId}/leads/${leadId}`, {
      status,
    });
    return data;
  },

  // Chats & Handoff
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

  // Discounts
  async listDiscounts(storeId: string): Promise<DiscountDTO[]> {
    const { data } = await apiGet<DiscountDTO[]>(`/seller/stores/${storeId}/discounts`);
    return data;
  },

  async createDiscount(storeId: string, payload: Record<string, unknown>): Promise<DiscountDTO> {
    const { data } = await apiPost<DiscountDTO>(`/seller/stores/${storeId}/discounts`, payload);
    return data;
  },

  async updateDiscount(
    storeId: string,
    discountId: string,
    payload: Record<string, unknown>
  ): Promise<DiscountDTO> {
    const { data } = await apiPatch<DiscountDTO>(
      `/seller/stores/${storeId}/discounts/${discountId}`,
      payload
    );
    return data;
  },

  async deleteDiscount(storeId: string, discountId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/discounts/${discountId}`);
  },

  // Shipping
  async getShipping(storeId: string): Promise<ShippingProfileDTO> {
    const { data } = await apiGet<ShippingProfileDTO>(`/seller/stores/${storeId}/shipping`);
    return data;
  },

  async upsertShipping(storeId: string, payload: ShippingProfileDTO): Promise<ShippingProfileDTO> {
    const { data } = await apiPut<ShippingProfileDTO>(`/seller/stores/${storeId}/shipping`, payload);
    return data;
  },

  // Contents
  async listContents(storeId: string): Promise<StoreContentDTO[]> {
    const { data } = await apiGet<StoreContentDTO[]>(`/seller/stores/${storeId}/contents`);
    return data;
  },

  async createContent(storeId: string, payload: Record<string, unknown>): Promise<StoreContentDTO> {
    const { data } = await apiPost<StoreContentDTO>(`/seller/stores/${storeId}/contents`, payload);
    return data;
  },

  async deleteContent(storeId: string, contentId: string): Promise<void> {
    await apiDelete(`/seller/stores/${storeId}/contents/${contentId}`);
  },

  // Store AI Config & Seller Assistant AI
  async getAiConfig(storeId: string): Promise<StoreAIConfigDTO> {
    const { data } = await apiGet<StoreAIConfigDTO>(`/seller/stores/${storeId}/ai-config`);
    return data;
  },

  async updateAiConfig(storeId: string, payload: Partial<StoreAIConfigDTO>): Promise<StoreAIConfigDTO> {
    const { data } = await apiPut<StoreAIConfigDTO>(`/seller/stores/${storeId}/ai-config`, payload);
    return data;
  },

  async runSellerAi(
    storeId: string,
    payload: { message: string; applyMutations?: boolean; history?: Array<{ role: 'user' | 'assistant'; content: string }> }
  ): Promise<SellerAIResponse> {
    const { data } = await apiPost<SellerAIResponse>(`/seller/stores/${storeId}/ai`, {
      applyMutations: true,
      ...payload,
    });
    return data;
  },

  // Analytics & Notifications
  async getAnalytics(storeId: string): Promise<AnalyticsPayload> {
    const { data } = await apiGet<AnalyticsPayload>(`/seller/stores/${storeId}/analytics`);
    return data;
  },

  async listNotifications(): Promise<SellerNotificationDTO[]> {
    const { data } = await apiGet<SellerNotificationDTO[]>('/me/notifications');
    return data;
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiPost(`/me/notifications/${id}/read`, {});
  },
};
