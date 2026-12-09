import type { PageBuilderAST } from './ast.js';

export type UserRole = 'customer' | 'seller' | 'super_admin';
export type FulfillmentType = 'physical' | 'digital' | 'service';
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refund_requested'
  | 'refunded';

export interface ApiSuccess<T, M = Record<string, unknown>> {
  ok: true;
  data: T;
  meta?: M;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T, M = Record<string, unknown>> = ApiSuccess<T, M> | ApiFailure;

export interface PaginatedMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  /**
   * True when the products list was served by the semantic (pgvector) fallback
   * instead of a lexical query match — i.e. the results are the closest
   * catalog neighbors, NOT exact matches for the query. Clients should say so
   * (search UI renders a fallback notice instead of implying the query matched).
   */
  semantic?: boolean;
}

export interface StoreDTO {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  subcategoryId: string;
  logoUrl: string | null;
  coverUrl: string | null;
  status: 'draft' | 'active' | 'suspended';
  isFeatured: boolean;
  ratingAvg: number;
  ratingCount: number;
  followerCount: number;
  productCount: number;
  salesCount: number;
  currency: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImageUrl?: string | null;
  createdAt: string;
}

export interface ProductVariantDTO {
  id: string;
  productId: string;
  title: string;
  sku: string | null;
  priceCents: number;
  stockQty: number;
  options: Record<string, string>;
  imageUrl: string | null;
  isDefault: boolean;
}

export interface ProductDTO {
  id: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  storeCurrency?: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  brand: string;
  fulfillmentType: FulfillmentType;
  categoryId: string;
  subcategoryId: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  stockQty: number;
  trackInventory: boolean;
  digitalFileUrl?: string | null;
  serviceDurationMins?: number | null;
  serviceSlots: Array<{ date?: string; startTime: string; endTime: string; available: boolean }>;
  wholesaleTiers: Array<{ minQty: number; unitPriceCents: number }>;
  images: string[];
  specs: Record<string, string>;
  tags: string[];
  status: 'draft' | 'active' | 'archived' | 'suspended';
  isFeatured: boolean;
  ratingAvg: number;
  ratingCount: number;
  salesCount: number;
  variants?: ProductVariantDTO[];
  createdAt: string;
}

export interface StoreWebsiteDTO {
  id: string;
  storeId: string;
  templateId: string;
  draftAst: PageBuilderAST;
  publishedAst: PageBuilderAST | null;
  publishedAt: string | null;
  version: number;
}

export interface ChatConversationDTO {
  id: string;
  storeId: string;
  customerId: string;
  customerName?: string;
  storeName?: string;
  storeSlug?: string;
  mode: 'ai' | 'human' | 'escalated';
  escalatedReason: string | null;
  unreadBySeller: number;
  unreadByCustomer: number;
  lastMessageAt: string;
}

export interface ChatMessageDTO {
  id: string;
  conversationId: string;
  senderId: string | null;
  senderRole: 'customer' | 'store_ai' | 'seller' | 'system';
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CartItemDTO {
  id: string;
  storeId: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  fulfillmentType: FulfillmentType;
  serviceSlot: Record<string, unknown> | null;
  /**
   * Set by GET /cart when the line's product or its store is no longer
   * active (draft/suspended/archived). The cart surfaces this IN PLACE
   * ("Currently unavailable") instead of letting the buyer discover it at
   * checkout submit. Absent when the line is buyable.
   */
  unavailable?: 'inactive_product' | 'inactive_store';
  product: {
    id: string;
    slug: string;
    title: string;
    images: string[];
    stockQty: number;
    trackInventory: boolean;
  };
  variant?: {
    id: string;
    title: string;
    stockQty: number;
  } | null;
}

export interface CartStoreBreakdownDTO {
  store: Pick<StoreDTO, 'id' | 'slug' | 'name' | 'logoUrl' | 'currency'>;
  shippingProfile: {
    flatRateCents: number;
    freeShippingThresholdCents: number | null;
    estimatedDays: string;
    taxRateBps: number;
  } | null;
  items: CartItemDTO[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  discountCode?: string | null;
}

export interface CartDTO {
  id: string | null;
  items: CartItemDTO[];
  stores: CartStoreBreakdownDTO[];
  totals: {
    itemCount: number;
    subtotalCents: number;
    discountCents: number;
    shippingCents: number;
    taxCents: number;
    totalCents: number;
  };
}

export interface OrderItemDTO {
  id: string;
  productId: string;
  variantId: string | null;
  title: string;
  variantTitle: string | null;
  fulfillmentType: FulfillmentType;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  digitalDownloadUrl: string | null;
  serviceSlot: Record<string, unknown> | null;
  imageUrl?: string | null;
}

export interface OrderDTO {
  id: string;
  orderNumber: string;
  customerId: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  storeCurrency?: string;
  status: OrderStatus;
  paymentMethod: 'cod' | 'simulated_card';
  paymentStatus: 'pending' | 'paid' | 'refunded';
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  discountCode: string | null;
  shippingAddress: Record<string, unknown> | null;
  trackingNumber: string | null;
  notes: string | null;
  items: OrderItemDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewDTO {
  totalUsers: number;
  totalStores: number;
  activeStores: number;
  totalOrders: number;
  totalGmvCents: number;
  flaggedReviewsCount: number;
  flaggedQnaCount: number;
}
