/**
 * Order fulfilment progress for the mobile orders list — mobile parity with
 * web `apps/web/src/features/commerce/order-status.ts` (the Amazon mini order
 * tracker, web PR #402). The server enforces the same lifecycle rules; these
 * helpers only decide what the tracker shows, so the list card never promises
 * a parcel the order will never have (digital downloads and booked services
 * are shown as delivered once confirmed, exactly like the web list and detail
 * page).
 */

import type { OrderStatus } from '@easyshop/shared';

export type OrderProgressState = 'done' | 'current' | 'todo';

export interface OrderProgressEntry {
  key: string;
  label: string;
  state: OrderProgressState;
}

/** Fulfilment timeline steps, in order (web TIMELINE_STEPS). */
export const TIMELINE_STEPS: ReadonlyArray<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

/**
 * Position on the fulfilment timeline per order status; null for states off
 * the timeline (cancelled / refund_requested / refunded) — those keep the
 * honest badge + description instead of a tracker that lies.
 */
export const ORDER_STATUS_STEP: Record<OrderStatus, number | null> = {
  pending: 0,
  confirmed: 1,
  processing: 2,
  shipped: 3,
  delivered: 4,
  cancelled: null,
  refund_requested: null,
  refunded: null,
};

/** One-line honest description per known status (web ORDER_STATUS_META.description). */
export const ORDER_STATUS_DESCRIPTION: Record<OrderStatus, string> = {
  pending: 'Order placed, waiting for the store to confirm.',
  confirmed: 'The store confirmed the order and is preparing it.',
  processing: 'The store is packing your order.',
  shipped: 'Your order is on its way.',
  delivered: 'Your order was delivered.',
  cancelled: 'This order was cancelled.',
  refund_requested: 'You asked for a return or refund; the store is reviewing it.',
  refunded: 'This order was refunded.',
};

export function isKnownOrderStatus(value: string): value is OrderStatus {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_STEP, value);
}

/**
 * Fulfilment progress for an on-timeline status. Orders that never ship
 * (digital downloads, booked services) are shown as delivered once confirmed,
 * so the timeline does not promise a parcel that will never arrive.
 */
export function orderTimeline(status: OrderStatus, hasPhysicalItems = true): OrderProgressEntry[] {
  const step = ORDER_STATUS_STEP[status];
  if (step === null) return [];
  const reached = hasPhysicalItems ? step : Math.max(step, TIMELINE_STEPS.length - 1);
  return TIMELINE_STEPS.map((entry, index) => ({
    key: entry.key,
    label: entry.label,
    state: index < reached ? ('done' as const) : index === reached ? ('current' as const) : ('todo' as const),
  }));
}

/**
 * Compact progress for the mobile orders list card — the Amazon mini order
 * tracker. Derives the physical-goods question from the order's own items
 * exactly like the detail page does, so the card and the detail page never
 * disagree about whether a parcel is coming. Returns [] for statuses off the
 * timeline (cancelled / refund_requested / refunded) and for unknown runtime
 * statuses: the caller keeps its honest badge and description instead of a
 * tracker that lies.
 */
export function orderListProgress(order: {
  status: string;
  items: ReadonlyArray<{ fulfillmentType?: string | null }>;
}): OrderProgressEntry[] {
  if (!isKnownOrderStatus(order.status)) return [];
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  return orderTimeline(order.status, hasPhysicalItems);
}
