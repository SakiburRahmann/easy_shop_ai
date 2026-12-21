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
  /** Seller WhatsApp number in E.164; null = channel not configured (no storefront button). */
  whatsappPhone?: string | null;
  /** Seller Messenger m.me username; null = channel not configured (no storefront button). */
  messengerUsername?: string | null;
  /** Business address as free text; null = not configured (no footer address block). */
  addressText?: string | null;
  /** Public business phone in E.164 (the listed number, distinct from the WhatsApp chat channel); null = not configured. */
  phone?: string | null;
  /** Weekly opening hours (day 0=Sunday per Date.getDay()); null = not configured. Shape validated by UpdateStoreSchema. */
  openingHours?: OpeningHoursRow[] | null;
  /** Social profiles (closed platform enum, https URLs); null = not configured. Shape validated by UpdateStoreSchema. */
  socialLinks?: SocialLink[] | null;
  /** WGS-84 latitude for the map embed + JSON-LD geo; the map renders only when lat AND lng are set (migration 2024). */
  addressLat?: number | null;
  /** WGS-84 longitude for the map embed + JSON-LD geo; the map renders only when lat AND lng are set (migration 2024). */
  addressLng?: number | null;
  /** Storefront-payload-only flag (GET /stores/:slug): the store has at least one published blog post — the only condition under which a Blog nav link exists (migration 2026 honesty rule: no published post, no blog affordance). */
  hasBlog?: boolean;
  createdAt: string;
}

/** One row of the seller's weekly opening hours (see OpeningHoursRowSchema). */
export interface OpeningHoursRow {
  day: number;
  closed: boolean;
  open?: string | null;
  close?: string | null;
}

/** One social profile (see SocialLinkSchema). */
export interface SocialLink {
  platform: 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin';
  url: string;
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

/** One row of a seller-authored size chart (a size label + one cell per column). */
export interface SizeGuideRowDTO {
  label: string;
  cells: string[];
}

/**
 * Seller-authored size chart (migration 2018, requirement (c)/(d)
 * residual). Rendered verbatim on the PDP as an accessible table — the API
 * sanitizes every string (shared sanitizeText) and SizeGuideSchema caps the
 * payload, so the client renders it as-is without a second escaping pass.
 * Absent/null on products whose seller has not authored one.
 */
export interface SizeGuideDTO {
  /** Measurement unit shown next to the chart title, e.g. 'cm' or 'in'. */
  unit: string;
  /** Optional seller note (fit guidance the seller stands behind). */
  note?: string;
  /** Measurement column headers, e.g. ['Chest', 'Waist', 'Length']. */
  columns: string[];
  /** Size rows, e.g. [{ label: 'S', cells: ['92', '74', '68'] }]. */
  rows: SizeGuideRowDTO[];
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
  /** Seller SKU when the product has one (absent/null in the DB becomes undefined here). */
  sku?: string;
  stockQty: number;
  trackInventory: boolean;
  digitalFileUrl?: string | null;
  serviceDurationMins?: number | null;
  serviceSlots: Array<{ date?: string; startTime: string; endTime: string; available: boolean }>;
  wholesaleTiers: Array<{ minQty: number; unitPriceCents: number }>;
  images: string[];
  specs: Record<string, string>;
  /** Optional size chart (null/absent when the seller has not authored one). */
  sizeGuide?: SizeGuideDTO | null;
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

// ============================================================================
// ADMIN OVERVIEW TRENDS CONTRACT — GET /admin/overview/trends payload
// ============================================================================
// One point per UTC calendar day for the requested preset range (7/30/90
// days, migration 2015 admin_overview_daily). `orders` counts every order
// created that day (parity with the lifetime totalOrders figure); `gmvCents`
// uses the revenue-grade filter of admin_gmv_cents (cancelled/refunded
// excluded). Wire shape only — clients keep their own view-models on top.

export interface AdminTrendPointDTO {
  /** UTC calendar day, `YYYY-MM-DD`. */
  day: string;
  orders: number;
  gmvCents: number;
  newUsers: number;
  newStores: number;
}

export interface AdminTrendsDTO {
  /** Echoed preset so clients can label the chart honestly. */
  days: number;
  /** Oldest day first, exactly `days` entries (zero-filled, never sparse). */
  series: AdminTrendPointDTO[];
}


// ============================================================================
// PDP READ CONTRACT — GET /products/:idOrSlug payload (baseline F3, maintainer)
// ============================================================================
// The authoritative wire shape emitted by the API's PDP route
// (apps/api/src/routes/marketplace.ts, `GET /products/:idOrSlug`). Promoted
// here from three duplicated local copies in the web app on 2026-12-10
// (audit-notes/audit-notes.md, finding F3) so Web, Mobile, and the API share
// one transport contract. Clients keep their own presentational view-models
// on top of these; nothing else about the response shape is implied.

/** Who answered a product question — mirrors the product_qna.answered_by
 *  CHECK constraint ('store_ai' | 'seller'). */
export type QnaAnswerer = 'store_ai' | 'seller';

export interface PdpReviewDTO {
  id: string;
  /** 1–5 (product_reviews.rating CHECK constraint). */
  rating: number;
  /** product_reviews.title is TEXT NOT NULL DEFAULT '' — never null on the wire. */
  title: string;
  body: string;
  verifiedPurchase: boolean;
  /** Falls back to 'Verified Shopper' server-side when the profile has no name. */
  authorName: string;
  authorAvatar: string | null;
  createdAt: string;
  helpfulCount: number;
  notHelpfulCount: number;
  /** Signed-in viewer's own vote on this review; null when not voted. */
  userVote: 1 | -1 | null;
}

export interface PdpQnaDTO {
  id: string;
  question: string;
  answer: string | null;
  answeredBy: QnaAnswerer | null;
  createdAt: string;
  answeredAt: string | null;
}

/** Honest shipping expectation for a product's store, read from the store's
 * default shipping profile. Optional + additive: absent (or null) means the
 * store has no default profile and the client renders nothing extra. */
export interface PdpShippingEstimateDTO {
  /** Store-authored lead time text, e.g. "3-5 business days". */
  estimatedDays: string;
  /** Free-shipping threshold in the store currency, if the store sets one. */
  freeShippingThresholdCents: number | null;
  /** Flat-rate shipping in the store currency, if the store sets one. */
  flatRateCents: number | null;
}

export interface PdpPayloadDTO {
  product: ProductDTO;
  /** Full mapped store row (mapStoreRow) — clients may read a subset. */
  store: StoreDTO | null;
  variants: ProductVariantDTO[];
  reviews: PdpReviewDTO[];
  qna: PdpQnaDTO[];
  crossSellProducts: ProductDTO[];
  /** Additive since RFC 006: shipping expectation for physical products. */
  shippingEstimate?: PdpShippingEstimateDTO | null;
}
