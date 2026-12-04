import type { OrderStatus } from '@easyshop/shared';

/**
 * Order lifecycle rules shared by the orders list, the order page and the
 * confirmation screen. The server enforces the same rules; these helpers only
 * decide which actions are offered, so the UI never shows a button that cannot
 * succeed.
 */
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface OrderStatusMeta {
  label: string;
  tone: StatusTone;
  /** Position on the fulfilment timeline; null for states off the timeline. */
  step: number | null;
  description: string;
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  pending: {
    label: 'Pending',
    tone: 'warning',
    step: 0,
    description: 'Order placed, waiting for the store to confirm.',
  },
  confirmed: {
    label: 'Confirmed',
    tone: 'info',
    step: 1,
    description: 'The store confirmed the order and is preparing it.',
  },
  processing: {
    label: 'Processing',
    tone: 'info',
    step: 2,
    description: 'The store is packing your order.',
  },
  shipped: {
    label: 'Shipped',
    tone: 'info',
    step: 3,
    description: 'Your order is on its way.',
  },
  delivered: {
    label: 'Delivered',
    tone: 'success',
    step: 4,
    description: 'Your order was delivered.',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'neutral',
    step: null,
    description: 'This order was cancelled.',
  },
  refund_requested: {
    label: 'Return requested',
    tone: 'warning',
    step: null,
    description: 'You asked for a return or refund; the store is reviewing it.',
  },
  refunded: {
    label: 'Refunded',
    tone: 'neutral',
    step: null,
    description: 'This order was refunded.',
  },
};

export const TIMELINE_STEPS: Array<{ key: string; label: string }> = [
  { key: 'pending', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

export function isKnownOrderStatus(value: string): value is OrderStatus {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_META, value);
}

export function orderStatusMeta(status: string): OrderStatusMeta {
  return isKnownOrderStatus(status) ? ORDER_STATUS_META[status] : ORDER_STATUS_META.pending;
}

export interface TimelineEntry {
  key: string;
  label: string;
  state: 'done' | 'current' | 'todo';
}

/**
 * Fulfilment progress for an on-timeline status. Orders that never ship
 * (digital downloads, booked services) are shown as delivered once confirmed,
 * so the timeline does not promise a parcel that will never arrive.
 */
export function orderTimeline(status: OrderStatus, hasPhysicalItems = true): TimelineEntry[] {
  const step = ORDER_STATUS_META[status].step;
  if (step === null) return [];
  const reached = hasPhysicalItems ? step : Math.max(step, TIMELINE_STEPS.length - 1);
  return TIMELINE_STEPS.map((entry, index) => ({
    ...entry,
    state: index < reached ? 'done' : index === reached ? 'current' : 'todo',
  }));
}

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return status === 'cancelled' || status === 'refunded' || status === 'delivered';
}

/** Mirrors the cancel route: an order can be cancelled until the store ships it. */
export function canCancelOrder(status: OrderStatus): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'processing';
}

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'refunded';

export const RETURN_STATUS_META: Record<ReturnStatus, { label: string; tone: StatusTone; description: string }> = {
  requested: { label: 'Requested', tone: 'warning', description: 'Waiting for the store to review the request.' },
  approved: { label: 'Approved', tone: 'info', description: 'The store approved the return. Send the item back to receive the refund.' },
  rejected: { label: 'Rejected', tone: 'danger', description: 'The store declined this request.' },
  refunded: { label: 'Refunded', tone: 'success', description: 'The refund was issued.' },
};

export function returnStatusMeta(status: string): { label: string; tone: StatusTone; description: string } {
  return (RETURN_STATUS_META as Record<string, { label: string; tone: StatusTone; description: string }>)[status] ?? {
    label: status,
    tone: 'neutral',
    description: '',
  };
}

/**
 * Returns need something to return. Physical orders qualify once delivered
 * (or while in transit, when the customer refuses the parcel); orders that
 * never ship (downloads, bookings) qualify as soon as they are confirmed.
 */
export function canRequestReturn(
  status: OrderStatus,
  options: { hasPhysicalItems: boolean; paymentStatus: 'pending' | 'paid' | 'refunded' },
): boolean {
  if (options.paymentStatus === 'refunded' || status === 'refund_requested') return false;
  if (status === 'cancelled') return false;
  if (options.hasPhysicalItems) {
    return status === 'shipped' || status === 'delivered';
  }
  return status === 'confirmed' || status === 'processing' || status === 'delivered';
}

export const ORDER_STATUS_FILTERS: Array<{ key: string; label: string; statuses: OrderStatus[] }> = [
  { key: 'all', label: 'All', statuses: [] },
  { key: 'open', label: 'In progress', statuses: ['pending', 'confirmed', 'processing'] },
  { key: 'shipped', label: 'Shipped', statuses: ['shipped'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'returns', label: 'Returns & refunds', statuses: ['refund_requested', 'refunded'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];
