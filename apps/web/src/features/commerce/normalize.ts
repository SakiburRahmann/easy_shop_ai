import type {
  AdminOverviewDTO,
  AdminTrendsDTO,
  CartDTO,
  CartItemDTO,
  CartStoreBreakdownDTO,
  OrderDTO,
  PaginatedMeta,
  ProductDTO,
  StoreDTO,
} from '@easyshop/shared';

/**
 * Boundary adapters for the commerce API.
 *
 * `@easyshop/shared` defines the response contracts, but the Worker is built
 * in parallel with this UI and a few list endpoints may wrap their rows. Each
 * `normalize*` function accepts the documented shape first and falls back to
 * the common wrappers, then guarantees the arrays and numbers the screens rely
 * on, so a missing field can never crash a page.
 */

type Raw = Record<string, unknown>;

export function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export function emptyCart(): CartDTO {
  return {
    id: null,
    items: [],
    stores: [],
    totals: {
      itemCount: 0,
      subtotalCents: 0,
      discountCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
    },
  };
}

function normalizeCartItem(raw: unknown): CartItemDTO | null {
  if (!isRecord(raw)) return null;
  const product = isRecord(raw.product) ? raw.product : null;
  const variant = isRecord(raw.variant) ? raw.variant : null;
  const id = asString(raw.id);
  const productId = asString(raw.productId ?? product?.id);
  if (!id || !productId) return null;
  return {
    id,
    storeId: asString(raw.storeId),
    productId,
    variantId: asNullableString(raw.variantId ?? variant?.id),
    quantity: asNumber(raw.quantity, 1),
    unitPriceCents: asNumber(raw.unitPriceCents ?? raw.priceCents),
    lineTotalCents: asNumber(raw.lineTotalCents ?? raw.totalCents, asNumber(raw.unitPriceCents) * asNumber(raw.quantity, 1)),
    fulfillmentType: readFulfilment(raw.fulfillmentType ?? product?.fulfillmentType),
    serviceSlot: isRecord(raw.serviceSlot) ? raw.serviceSlot : null,
    product: {
      id: productId,
      slug: asString(product?.slug ?? raw.productSlug),
      title: asString(product?.title ?? raw.title, 'Product'),
      images: asArray<string>(product?.images ?? raw.images),
      stockQty: asNumber(product?.stockQty, 0),
      trackInventory: product?.trackInventory !== false,
    },
    variant: variant
      ? { id: asString(variant.id), title: asString(variant.title), stockQty: asNumber(variant.stockQty, 0) }
      : null,
  };
}

function readFulfilment(value: unknown): CartItemDTO['fulfillmentType'] {
  return value === 'digital' || value === 'service' ? value : 'physical';
}

function normalizeStoreBreakdown(raw: unknown, fallbackItems: CartItemDTO[]): CartStoreBreakdownDTO | null {
  if (!isRecord(raw)) return null;
  const store = isRecord(raw.store) ? raw.store : null;
  const storeId = asString(raw.storeId ?? store?.id);
  if (!storeId) return null;
  const profile = isRecord(raw.shippingProfile) ? raw.shippingProfile : null;
  const items = asArray<CartItemDTO>(raw.items)
    .map(normalizeCartItem)
    .filter((item): item is CartItemDTO => item !== null);
  const resolvedItems = items.length > 0 ? items : fallbackItems.filter((item) => item.storeId === storeId);
  const subtotalCents = asNumber(raw.subtotalCents);
  const discountCents = asNumber(raw.discountCents);
  const shippingCents = asNumber(raw.shippingCents);
  const taxCents = asNumber(raw.taxCents);
  return {
    store: {
      id: storeId,
      slug: asString(store?.slug ?? raw.storeSlug),
      name: asString(store?.name ?? raw.storeName, 'Store'),
      logoUrl: asNullableString(store?.logoUrl ?? raw.logoUrl),
      currency: asString(store?.currency ?? raw.currency, 'USD'),
    },
    shippingProfile: profile
      ? {
          flatRateCents: asNumber(profile.flatRateCents),
          freeShippingThresholdCents: asNullableNumber(profile.freeShippingThresholdCents),
          estimatedDays: asString(profile.estimatedDays),
          taxRateBps: asNumber(profile.taxRateBps),
        }
      : null,
    items: resolvedItems,
    subtotalCents,
    discountCents,
    shippingCents,
    taxCents,
    totalCents: asNumber(raw.totalCents, subtotalCents - discountCents + shippingCents + taxCents),
    discountCode: asNullableString(raw.discountCode ?? raw.code),
  };
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeCart(raw: unknown): CartDTO {
  if (!isRecord(raw)) return emptyCart();
  const items = asArray<CartItemDTO>(raw.items ?? raw.lines)
    .map(normalizeCartItem)
    .filter((item): item is CartItemDTO => item !== null);
  const stores = asArray<CartStoreBreakdownDTO>(raw.stores ?? raw.groups)
    .map((group) => normalizeStoreBreakdown(group, items))
    .filter((group): group is CartStoreBreakdownDTO => group !== null);

  // Items whose store has no breakdown yet still need a group so they are
  // never silently dropped from the page.
  const grouped = new Set(stores.map((group) => group.store.id));
  for (const item of items) {
    if (grouped.has(item.storeId)) continue;
    grouped.add(item.storeId);
    stores.push({
      store: { id: item.storeId, slug: '', name: 'Store', logoUrl: null, currency: 'USD' },
      shippingProfile: null,
      items: [item],
      subtotalCents: item.lineTotalCents,
      discountCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: item.lineTotalCents,
      discountCode: null,
    });
  }

  const totalsRaw = isRecord(raw.totals) ? raw.totals : null;
  const sum = (pick: (group: CartStoreBreakdownDTO) => number) => stores.reduce((acc, group) => acc + pick(group), 0);
  return {
    id: asNullableString(raw.id),
    items,
    stores,
    totals: {
      itemCount: totalsRaw
        ? asNumber(totalsRaw.itemCount, items.reduce((acc, item) => acc + item.quantity, 0))
        : items.reduce((acc, item) => acc + item.quantity, 0),
      subtotalCents: totalsRaw ? asNumber(totalsRaw.subtotalCents, sum((g) => g.subtotalCents)) : sum((g) => g.subtotalCents),
      discountCents: totalsRaw ? asNumber(totalsRaw.discountCents, sum((g) => g.discountCents)) : sum((g) => g.discountCents),
      shippingCents: totalsRaw ? asNumber(totalsRaw.shippingCents, sum((g) => g.shippingCents)) : sum((g) => g.shippingCents),
      taxCents: totalsRaw ? asNumber(totalsRaw.taxCents, sum((g) => g.taxCents)) : sum((g) => g.taxCents),
      totalCents: totalsRaw ? asNumber(totalsRaw.totalCents, sum((g) => g.totalCents)) : sum((g) => g.totalCents),
    },
  };
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export interface PageResult<T> {
  items: T[];
  meta: PaginatedMeta;
}

export function normalizePage<T>(data: unknown, meta?: unknown, page = 1, limit = 24): PageResult<T> {
  const items = Array.isArray(data)
    ? (data as T[])
    : asArray<T>(
        isRecord(data)
          ? data.items ?? data.orders ?? data.stores ?? data.products ?? data.reviews ?? data.rows ?? data.data
          : [],
      );
  const metaRaw = isRecord(meta) ? meta : null;
  const total = metaRaw ? asNumber(metaRaw.total, items.length) : items.length;
  const resolvedLimit = metaRaw ? asNumber(metaRaw.limit, limit) : limit;
  const resolvedPage = metaRaw ? asNumber(metaRaw.page, page) : page;
  return {
    items,
    meta: {
      page: resolvedPage,
      limit: resolvedLimit,
      total,
      totalPages: metaRaw ? asNumber(metaRaw.totalPages, Math.max(1, Math.ceil(total / Math.max(1, resolvedLimit)))) : Math.max(1, Math.ceil(total / Math.max(1, limit))),
    },
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

function normalizeOrderItem(raw: unknown): OrderDTO['items'][number] | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const productId = asString(raw.productId);
  if (!id || !productId) return null;
  const quantity = asNumber(raw.quantity, 1);
  const unitPriceCents = asNumber(raw.unitPriceCents ?? raw.priceCents);
  return {
    id,
    productId,
    variantId: asNullableString(raw.variantId),
    title: asString(raw.title, 'Product'),
    variantTitle: asNullableString(raw.variantTitle),
    fulfillmentType: readFulfilment(raw.fulfillmentType),
    quantity,
    unitPriceCents,
    lineTotalCents: asNumber(raw.lineTotalCents ?? raw.totalCents, unitPriceCents * quantity),
    digitalDownloadUrl: asNullableString(raw.digitalDownloadUrl),
    serviceSlot: isRecord(raw.serviceSlot) ? raw.serviceSlot : null,
  };
}

export function normalizeOrder(raw: unknown): OrderDTO | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;
  const subtotalCents = asNumber(raw.subtotalCents);
  const discountCents = asNumber(raw.discountCents);
  const shippingCents = asNumber(raw.shippingCents);
  const taxCents = asNumber(raw.taxCents);
  const discountCode = asNullableString(raw.discountCode ?? raw.discount_code);
  const shippingAddressRaw = raw.shippingAddress ?? raw.shipping_address;
  const shippingAddress: Record<string, unknown> | null = isRecord(shippingAddressRaw) ? shippingAddressRaw : null;
  const trackingNumber = asNullableString(raw.trackingNumber ?? raw.tracking_number);
  const notes = asNullableString(raw.notes);
  const items = asArray<OrderDTO['items'][number]>(raw.items)
    .map(normalizeOrderItem)
    .filter((item): item is OrderDTO['items'][number] => item !== null);
  const status = asString(raw.status, 'pending');
  const createdAt = asString(raw.createdAt ?? raw.created_at, '');
  return {
    id,
    orderNumber: asString(raw.orderNumber ?? raw.order_number, id),
    customerId: asString(raw.customerId ?? raw.customer_id),
    storeId: asString(raw.storeId ?? raw.store_id),
    storeName: isRecord(raw.store) ? asString(raw.store.name) : asNullableString(raw.storeName ?? raw.store_name) ?? undefined,
    storeSlug: isRecord(raw.store) ? asString(raw.store.slug) : asNullableString(raw.storeSlug ?? raw.store_slug) ?? undefined,
    status: status as OrderDTO['status'],
    paymentMethod: raw.paymentMethod === 'simulated_card' || raw.payment_method === 'simulated_card' ? 'simulated_card' : 'cod',
    paymentStatus:
      raw.paymentStatus === 'paid' || raw.paymentStatus === 'refunded'
        ? raw.paymentStatus
        : raw.payment_status === 'paid' || raw.payment_status === 'refunded'
          ? raw.payment_status
          : 'pending',
    subtotalCents,
    discountCents,
    shippingCents,
    taxCents,
    totalCents: asNumber(raw.totalCents ?? raw.total_cents, subtotalCents - discountCents + shippingCents + taxCents),
    discountCode,
    shippingAddress,
    trackingNumber,
    notes,
    items,
    createdAt,
    updatedAt: asString(raw.updatedAt ?? raw.updated_at, createdAt),
  };
}

export function normalizeOrdersPage(data: unknown, meta?: unknown, page = 1, limit = 24): PageResult<OrderDTO> {
  const result = normalizePage<unknown>(data, meta, page, limit);
  const orders = result.items.map(normalizeOrder).filter((order): order is OrderDTO => order !== null);
  return { items: orders, meta: result.meta };
}

/** `POST /checkout` returns the created orders: `{ orders }`, an array, or one order. */
export function normalizeCheckoutOrders(data: unknown): OrderDTO[] {
  const candidate = Array.isArray(data) ? data : isRecord(data) && Array.isArray(data.orders) ? data.orders : [data];
  return asArray<unknown>(candidate)
    .map(normalizeOrder)
    .filter((order): order is OrderDTO => order !== null);
}

// ---------------------------------------------------------------------------
// Wishlist, following, notifications
// ---------------------------------------------------------------------------

export interface WishlistEntry {
  productId: string;
  createdAt: string | null;
  product: ProductDTO | null;
}

function looksLikeProduct(raw: Raw): boolean {
  return typeof raw.slug === 'string' && typeof raw.title === 'string';
}

export function normalizeWishlist(data: unknown): WishlistEntry[] {
  return asArray<unknown>(Array.isArray(data) ? data : isRecord(data) ? data.items ?? data.products ?? data.wishlist : [])
    .map((entry): WishlistEntry | null => {
      if (!isRecord(entry)) return null;
      const productRaw = isRecord(entry.product) ? entry.product : looksLikeProduct(entry) ? entry : null;
      const productId = asString(productRaw?.id ?? entry.productId ?? entry.product_id);
      if (!productId) return null;
      return {
        productId,
        createdAt: asNullableString(entry.createdAt ?? entry.created_at),
        product: productRaw ? (productRaw as unknown as ProductDTO) : null,
      };
    })
    .filter((entry): entry is WishlistEntry => entry !== null);
}

export interface FollowingEntry {
  storeId: string;
  createdAt: string | null;
  store: StoreDTO | null;
}

function looksLikeStore(raw: Raw): boolean {
  return typeof raw.slug === 'string' && typeof raw.name === 'string';
}

export function normalizeFollowing(data: unknown): FollowingEntry[] {
  return asArray<unknown>(Array.isArray(data) ? data : isRecord(data) ? data.items ?? data.stores ?? data.following : [])
    .map((entry): FollowingEntry | null => {
      if (!isRecord(entry)) return null;
      const storeRaw = isRecord(entry.store) ? entry.store : looksLikeStore(entry) ? entry : null;
      const storeId = asString(storeRaw?.id ?? entry.storeId ?? entry.store_id);
      if (!storeId) return null;
      return {
        storeId,
        createdAt: asNullableString(entry.createdAt ?? entry.created_at),
        store: storeRaw ? (storeRaw as unknown as StoreDTO) : null,
      };
    })
    .filter((entry): entry is FollowingEntry => entry !== null);
}

export interface NotificationDTO {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
  storeId: string | null;
}

export function normalizeNotifications(data: unknown): NotificationDTO[] {
  return asArray<unknown>(Array.isArray(data) ? data : isRecord(data) ? data.items ?? data.notifications : [])
    .map((entry): NotificationDTO | null => {
      if (!isRecord(entry)) return null;
      const id = asString(entry.id);
      if (!id) return null;
      return {
        id,
        type: asString(entry.type, 'general'),
        title: asString(entry.title, 'Notification'),
        body: asString(entry.body),
        link: asNullableString(entry.link),
        isRead: entry.isRead === true || entry.is_read === true,
        createdAt: asString(entry.createdAt ?? entry.created_at, ''),
        storeId: asNullableString(entry.storeId ?? entry.store_id),
      };
    })
    .filter((entry): entry is NotificationDTO => entry !== null);
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export function normalizeAdminOverview(data: unknown): AdminOverviewDTO {
  const raw = isRecord(data) ? data : {};
  return {
    totalUsers: asNumber(raw.totalUsers ?? raw.total_users),
    totalStores: asNumber(raw.totalStores ?? raw.total_stores),
    activeStores: asNumber(raw.activeStores ?? raw.active_stores),
    totalOrders: asNumber(raw.totalOrders ?? raw.total_orders),
    totalGmvCents: asNumber(raw.totalGmvCents ?? raw.total_gmv_cents),
    flaggedReviewsCount: asNumber(raw.flaggedReviewsCount ?? raw.flagged_reviews_count),
    flaggedQnaCount: asNumber(raw.flaggedQnaCount ?? raw.flagged_qna_count),
  };
}

export function normalizeAdminTrends(data: unknown): AdminTrendsDTO {
  const raw = isRecord(data) ? data : {};
  const series = Array.isArray(raw.series) ? raw.series : [];
  return {
    days: asNumber(raw.days) || 30,
    series: series.map((point) => {
      const p = isRecord(point) ? point : {};
      return {
        day: asString(p.day),
        orders: asNumber(p.orders),
        gmvCents: asNumber(p.gmvCents ?? p.gmv_cents),
        newUsers: asNumber(p.newUsers ?? p.new_users),
        newStores: asNumber(p.newStores ?? p.new_stores),
      };
    }),
  };
}

/** Queue names as used by `PATCH /admin/moderation/:kind/:id`. */
export type ModerationKind = 'product-review' | 'store-review' | 'qna';

export interface ModerationItem {
  id: string;
  kind: ModerationKind;
  status: string;
  title: string;
  body: string;
  productId: string | null;
  productSlug: string | null;
  productName: string | null;
  storeId: string | null;
  storeSlug: string | null;
  storeName: string | null;
  authorName: string | null;
  rating: number | null;
  createdAt: string;
}

export interface ModerationQueue {
  reviews: ModerationItem[];
  storeReviews: ModerationItem[];
  questions: ModerationItem[];
}

function normalizeModerationItem(kind: ModerationKind, raw: unknown): ModerationItem | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;
  const product = isRecord(raw.product) ? raw.product : isRecord(raw.products) ? raw.products : null;
  const store = isRecord(raw.store) ? raw.store : isRecord(raw.stores) ? raw.stores : null;
  const author = isRecord(raw.author) ? raw.author : isRecord(raw.profiles) ? raw.profiles : null;
  const rating = asNumber(raw.rating, Number.NaN);
  const question = asString(raw.question);
  const answer = asNullableString(raw.answer);
  return {
    id,
    kind,
    status: asString(raw.status, 'published'),
    title: asString(raw.title, kind === 'qna' ? question : ''),
    body: asString(raw.body, kind === 'qna' ? answer ?? question : ''),
    productId: asNullableString(raw.productId ?? raw.product_id ?? product?.id),
    productSlug: asNullableString(product?.slug ?? raw.productSlug ?? raw.product_slug),
    productName: asNullableString(product?.title ?? raw.productTitle ?? raw.product_title),
    storeId: asNullableString(raw.storeId ?? raw.store_id ?? store?.id),
    storeSlug: asNullableString(store?.slug ?? raw.storeSlug ?? raw.store_slug),
    storeName: asNullableString(store?.name ?? raw.storeName ?? raw.store_name),
    authorName: asNullableString(author?.fullName ?? author?.full_name ?? raw.authorName ?? raw.author_name ?? raw.customerName),
    rating: Number.isNaN(rating) ? null : rating,
    createdAt: asString(raw.createdAt ?? raw.created_at, ''),
  };
}

export function normalizeModeration(data: unknown): ModerationQueue {
  const raw = isRecord(data) ? data : {};
  const reviewsRaw = raw.reviews ?? raw.flaggedReviews ?? raw.flagged_reviews ?? [];
  const storeReviewsRaw = raw.storeReviews ?? raw.store_reviews ?? [];
  const questionsRaw = raw.questions ?? raw.qna ?? raw.flaggedQna ?? raw.flagged_qna ?? [];
  return {
    reviews: asArray<unknown>(reviewsRaw)
      .map((item) => normalizeModerationItem('product-review', item))
      .filter((item): item is ModerationItem => item !== null),
    storeReviews: asArray<unknown>(storeReviewsRaw)
      .map((item) => normalizeModerationItem('store-review', item))
      .filter((item): item is ModerationItem => item !== null),
    questions: asArray<unknown>(questionsRaw)
      .map((item) => normalizeModerationItem('qna', item))
      .filter((item): item is ModerationItem => item !== null),
  };
}

export type AdminUserRole = 'customer' | 'seller' | 'super_admin';

export interface AdminUserDTO {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: AdminUserRole;
  storeCount: number;
  orderCount: number;
  createdAt: string;
}

export function normalizeAdminUsers(data: unknown): AdminUserDTO[] {
  return asArray<unknown>(data)
    .map((entry): AdminUserDTO | null => {
      if (!isRecord(entry)) return null;
      const id = asString(entry.id);
      if (!id) return null;
      const rawRole = asString(entry.role, 'customer');
      const role: AdminUserRole = rawRole === 'seller' || rawRole === 'super_admin' ? rawRole : 'customer';
      return {
        id,
        email: asString(entry.email),
        fullName: asString(entry.fullName ?? entry.full_name),
        avatarUrl: asNullableString(entry.avatarUrl ?? entry.avatar_url),
        role,
        storeCount: asNumber(entry.storeCount ?? entry.store_count),
        orderCount: asNumber(entry.orderCount ?? entry.order_count),
        createdAt: asString(entry.createdAt ?? entry.created_at),
      };
    })
    .filter((entry): entry is AdminUserDTO => entry !== null);
}

export function readPagination(raw: unknown, fallback: { page: number; limit: number }): PaginatedMeta {
  if (!isRecord(raw)) return { ...fallback, total: 0, totalPages: 1 };
  return {
    page: asNumber(raw.page, fallback.page),
    limit: asNumber(raw.limit, fallback.limit),
    total: asNumber(raw.total),
    totalPages: asNumber(raw.totalPages, 1),
  };
}
