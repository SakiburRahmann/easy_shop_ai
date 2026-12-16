import type { AdminOverviewDTO, AdminTrendsDTO, OrderDTO, PaginatedMeta, ProductDTO, StoreDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, ApiClientError } from '@/lib/api-client';
import type { UserProfile } from '@/lib/auth-context';
import type { Address } from './checkout-rules';
import type { OrderStatusEvent } from './order-status';
import {
  asNumber,
  asNullableString,
  asString,
  isRecord,
  normalizeAdminOverview,
  normalizeAdminTrends,
  normalizeAdminUsers,
  normalizeCheckoutOrders,
  normalizeFollowing,
  normalizeModeration,
  normalizeNotifications,
  normalizeOrder,
  normalizeOrdersPage,
  normalizePage,
  normalizeWishlist,
  type AdminUserDTO,
  type AdminUserRole,
  type FollowingEntry,
  type ModerationQueue,
  type NotificationDTO,
  type PageResult,
  type WishlistEntry,
} from './normalize';

/**
 * Typed calls for the commerce routes of the Worker API (`/api/v1`). The
 * envelopes are unwrapped by `@/lib/api-client`; this module adds the query
 * strings, the normalizers and a stable error message for the UI.
 */

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiClientError) return error.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiClientError && (error.status === 401 || error.code === 'UNAUTHORIZED');
}

// ---------------------------------------------------------------------------
// Profile and saved addresses
// ---------------------------------------------------------------------------

export interface ProfileResponse {
  profile: UserProfile | null;
  stores: StoreDTO[];
}

export async function getMyProfile(): Promise<ProfileResponse> {
  const { data } = await apiGet<{ profile: UserProfile; stores?: StoreDTO[] }>('/me');
  return { profile: data?.profile ?? null, stores: data?.stores ?? [] };
}

export async function updateProfile(body: {
  fullName?: string;
  phone?: string;
  avatarUrl?: string;
  savedAddresses?: Address[];
}): Promise<UserProfile | null> {
  const { data } = await apiPatch<UserProfile | { profile: UserProfile }>('/me', body);
  if (data && typeof data === 'object' && 'profile' in data && data.profile) return data.profile;
  return (data as UserProfile | null) ?? null;
}

// ---------------------------------------------------------------------------
// Checkout and orders
// ---------------------------------------------------------------------------

export interface CheckoutPayload {
  idempotencyKey: string;
  paymentMethod: 'cod' | 'simulated_card';
  shippingAddress?: Address;
  discountCodesByStore: Record<string, string>;
  notes?: string;
}

/** Creates one order per store and returns them in the server's order. */
export async function submitCheckout(payload: CheckoutPayload): Promise<OrderDTO[]> {
  const { data } = await apiPost<unknown>('/checkout', payload);
  return normalizeCheckoutOrders(data);
}

export interface OrderListParams {
  page?: number;
  limit?: number;
  status?: string;
}

export async function getOrders(params: OrderListParams = {}): Promise<PageResult<OrderDTO>> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 12;
  const { data, meta } = await apiGet<unknown, PaginatedMeta>(`/orders${buildQuery({ page, limit, status: params.status })}`);
  return normalizeOrdersPage(data, meta, page, limit);
}

/** A return or refund request attached to an order (`order_returns` row). */
export interface ReturnRequest {
  id: string;
  status: 'requested' | 'approved' | 'rejected' | 'refunded' | string;
  reason: string;
  refundCents: number;
  sellerNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail {
  order: OrderDTO;
  returns: ReturnRequest[];
  /** Real status transitions (migration 2005); empty for pre-2005 orders or API degrade. */
  statusHistory: OrderStatusEvent[];
}

function normalizeReturnRequest(raw: unknown): ReturnRequest | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;
  return {
    id,
    status: asString(raw.status, 'requested'),
    reason: asString(raw.reason),
    refundCents: asNumber(raw.refundCents ?? raw.refund_cents),
    sellerNote: asNullableString(raw.sellerNote ?? raw.seller_note),
    createdAt: asString(raw.createdAt ?? raw.created_at),
    updatedAt: asString(raw.updatedAt ?? raw.updated_at, asString(raw.createdAt ?? raw.created_at)),
  };
}

/** The status trail is presentation-only: malformed rows drop instead of failing the page. */
function normalizeStatusHistory(raw: unknown): OrderStatusEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((row) => ({
      id: asNullableString(row.id) ?? undefined,
      fromStatus: asNullableString(row.fromStatus ?? row.from_status),
      toStatus: asString(row.toStatus ?? row.to_status),
      note: asString(row.note),
      createdAt: asString(row.createdAt ?? row.created_at),
    }))
    .filter((row) => row.toStatus.length > 0);
}

/** `GET /orders/:id` answers `{ order, returns, statusHistory }`. */
export async function getOrderDetail(orderId: string): Promise<OrderDetail> {
  const { data } = await apiGet<unknown>(`/orders/${encodeURIComponent(orderId)}`);
  const source = isRecord(data) && isRecord(data.order) ? data.order : data;
  const order = normalizeOrder(source);
  if (!order) throw new ApiClientError('INVALID_RESPONSE', 'The order could not be read.', 200);
  const returns = isRecord(data) && Array.isArray(data.returns) ? data.returns : [];
  const statusHistory = isRecord(data) ? normalizeStatusHistory(data.statusHistory) : [];
  return {
    order,
    returns: returns.map(normalizeReturnRequest).filter((entry): entry is ReturnRequest => entry !== null),
    statusHistory,
  };
}

export async function getOrder(orderId: string): Promise<OrderDTO> {
  return (await getOrderDetail(orderId)).order;
}

/** The cancel route answers `{ order }` with the cancelled order. */
export async function cancelOrder(orderId: string): Promise<OrderDTO> {
  const { data } = await apiPost<unknown>(`/orders/${encodeURIComponent(orderId)}/cancel`);
  const source = isRecord(data) && isRecord(data.order) ? data.order : data;
  const order = normalizeOrder(source);
  if (order) return order;
  return getOrder(orderId);
}

/**
 * The return route answers `{ returnRequest }` and moves the order to
 * `refund_requested`, so the fresh order is read back for the UI.
 */
export async function requestOrderReturn(orderId: string, reason: string): Promise<OrderDTO> {
  await apiPost<unknown>(`/orders/${encodeURIComponent(orderId)}/returns`, { reason });
  return getOrder(orderId);
}

/** Submits or updates a customer's store-level review (PRD 3.1). */
export async function submitStoreReview(
  storeId: string,
  body: { rating: number; title?: string; body: string },
): Promise<void> {
  await apiPost<unknown>(`/stores/${encodeURIComponent(storeId)}/reviews`, body);
}

export interface DiscountValidation {
  code: string;
  discountCents: number;
  type: 'percentage' | 'fixed' | string;
  value: number;
}

/**
 * Checks a promo code against a store's subtotal without placing the order.
 * Rejects with `DISCOUNT_NOT_FOUND` or `DISCOUNT_INELIGIBLE`; the server
 * validates the code again when the order is placed.
 */
export async function validateDiscount(storeId: string, code: string, subtotalCents: number): Promise<DiscountValidation> {
  const { data } = await apiPost<DiscountValidation>('/discounts/validate', { storeId, code, subtotalCents });
  return data;
}

// ---------------------------------------------------------------------------
// Wishlist and following
// ---------------------------------------------------------------------------

export async function getWishlist(): Promise<WishlistEntry[]> {
  const { data } = await apiGet<unknown>('/me/wishlist');
  return normalizeWishlist(data);
}

export async function addWishlistEntry(productId: string): Promise<WishlistEntry[]> {
  const { data } = await apiPost<unknown>(`/me/wishlist/${encodeURIComponent(productId)}`);
  return normalizeWishlist(data);
}

export async function removeWishlistEntry(productId: string): Promise<void> {
  await apiDelete(`/me/wishlist/${encodeURIComponent(productId)}`);
}

export async function getFollowing(): Promise<FollowingEntry[]> {
  const { data } = await apiGet<unknown>('/me/following');
  return normalizeFollowing(data);
}

export async function followStore(storeId: string): Promise<void> {
  await apiPost(`/stores/${encodeURIComponent(storeId)}/follow`);
}

export async function unfollowStore(storeId: string): Promise<void> {
  await apiDelete(`/stores/${encodeURIComponent(storeId)}/follow`);
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export async function getNotifications(): Promise<NotificationDTO[]> {
  const { data } = await apiGet<unknown>('/notifications');
  return normalizeNotifications(data);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await apiPost(`/notifications/${encodeURIComponent(notificationId)}/read`);
}

/** Uses the atomic bulk endpoint, falling back to per-id calls if unavailable. */
export async function markAllNotificationsRead(ids: string[] = []): Promise<void> {
  try {
    await apiPost('/notifications/read-all');
    return;
  } catch (err) {
    if (!(err instanceof ApiClientError && err.status === 404)) {
      throw err;
    }
  }
  for (const id of ids) {
    try {
      await markNotificationRead(id);
    } catch {
      // A single failed row must not stop the rest; the page re-syncs afterwards.
    }
  }
}

// ---------------------------------------------------------------------------
// Super-admin console
// ---------------------------------------------------------------------------

export async function getAdminOverview(): Promise<AdminOverviewDTO> {
  const { data } = await apiGet<unknown>('/admin/overview');
  return normalizeAdminOverview(data);
}

/** Range presets accepted by the admin overview trends + CSV export. */
export type AdminOverviewRangeDays = 7 | 30 | 90;

/** Daily platform activity for the preset range (oldest day first). */
export async function getAdminOverviewTrends(days: AdminOverviewRangeDays): Promise<AdminTrendsDTO> {
  const { data } = await apiGet<unknown>(`/admin/overview/trends${buildQuery({ days })}`);
  return normalizeAdminTrends(data);
}

export interface AdminListParams {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
}

export async function getAdminStores(params: AdminListParams = {}): Promise<PageResult<StoreDTO>> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 12;
  const { data, meta } = await apiGet<unknown, PaginatedMeta>(
    `/admin/stores${buildQuery({ page, limit, q: params.q, status: params.status })}`,
  );
  return normalizePage<StoreDTO>(data, meta, page, limit);
}

export async function getAdminProducts(params: AdminListParams = {}): Promise<PageResult<ProductDTO>> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 12;
  const { data, meta } = await apiGet<unknown, PaginatedMeta>(
    `/admin/products${buildQuery({ page, limit, q: params.q, status: params.status })}`,
  );
  return normalizePage<ProductDTO>(data, meta, page, limit);
}

export interface AdminModerationBody {
  status?: 'active' | 'draft' | 'archived' | 'suspended' | 'published' | 'flagged' | 'hidden';
  isFeatured?: boolean;
}

export async function updateAdminStore(storeId: string, body: AdminModerationBody): Promise<void> {
  await apiPatch(`/admin/stores/${encodeURIComponent(storeId)}`, body);
}

export async function updateAdminProduct(productId: string, body: AdminModerationBody): Promise<void> {
  await apiPatch(`/admin/products/${encodeURIComponent(productId)}`, body);
}

/** Per-item report of `POST /admin/{stores|products}/batch-status` (S1-C):
 * ids that do not exist come back ok:false with NOT_FOUND and are never touched. */
export interface AdminBatchStatusResponse {
  results: { id: string; ok: boolean; reason?: string }[];
  updated: number;
  notFound: number;
}

async function adminBatchStatus(
  kind: 'stores' | 'products',
  ids: string[],
  action: 'activate' | 'suspend',
): Promise<AdminBatchStatusResponse> {
  const { data } = await apiPost<AdminBatchStatusResponse>(`/admin/${kind}/batch-status`, { ids, action });
  return data;
}

export async function batchAdminStores(ids: string[], action: 'activate' | 'suspend'): Promise<AdminBatchStatusResponse> {
  return adminBatchStatus('stores', ids, action);
}

export async function batchAdminProducts(ids: string[], action: 'activate' | 'suspend'): Promise<AdminBatchStatusResponse> {
  return adminBatchStatus('products', ids, action);
}

export async function getAdminModeration(status?: string): Promise<ModerationQueue> {
  const { data } = await apiGet<unknown>(`/admin/moderation${buildQuery({ status })}`);
  return normalizeModeration(data);
}

/** Path segment of `PATCH /admin/moderation/:kind/:id` for each queue. */
export type ModerationKind = 'product-review' | 'store-review' | 'qna';

export async function moderateContent(
  kind: ModerationKind,
  id: string,
  body: { status: 'published' | 'hidden' | 'flagged' },
): Promise<void> {
  await apiPatch(`/admin/moderation/${kind}/${encodeURIComponent(id)}`, body);
}

export interface AdminUsersParams {
  page?: number;
  limit?: number;
  q?: string;
  role?: string;
}

export async function getAdminUsers(params: AdminUsersParams = {}): Promise<PageResult<AdminUserDTO>> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 15;
  const { data, meta } = await apiGet<unknown, PaginatedMeta>(
    `/admin/users${buildQuery({ page, limit, q: params.q, role: params.role })}`,
  );
  const items = normalizeAdminUsers(data);
  return { items, meta: meta ?? { page, limit, total: items.length, totalPages: 1 } };
}

export async function updateAdminUserRole(userId: string, role: AdminUserRole): Promise<void> {
  await apiPatch(`/admin/users/${encodeURIComponent(userId)}`, { role });
}
