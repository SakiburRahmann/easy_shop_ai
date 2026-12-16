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

/**
 * Compact progress for the /orders list card — the Amazon mini order tracker.
 * Derives the physical-goods question from the order's own items exactly like
 * the detail page does, so the card and the detail page never disagree about
 * whether a parcel is coming. Returns [] for statuses off the timeline
 * (cancelled / refund_requested / refunded) and for unknown runtime statuses:
 * the caller keeps its honest sentence instead of a tracker that lies.
 */
export function orderListProgress(order: {
  status: string;
  items: ReadonlyArray<{ fulfillmentType?: string | null }>;
}): TimelineEntry[] {
  if (!isKnownOrderStatus(order.status)) return [];
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  return orderTimeline(order.status, hasPhysicalItems);
}

/** Row of `GET /orders/:id -> statusHistory` (migration 2005, camelCase DTO). */
export interface OrderStatusEvent {
  id?: string;
  fromStatus?: string | null;
  toStatus?: string;
  note?: string;
  createdAt?: string;
}

export interface TrackedTimelineEntry extends TimelineEntry {
  /** Real transition time for this step, when the event trail has one. */
  at?: string;
  /** Note recorded with the transition (carrier line, cancel reason, ...). */
  note?: string;
}

/**
 * Drop malformed/unusable rows instead of crashing the order page. Only
 * transitions into known order statuses can be placed on the tracker; rows
 * without a usable timestamp still survive so their note stays visible.
 */
function sanitizeHistory(history: OrderStatusEvent[] | undefined | null): OrderStatusEvent[] {
  if (!Array.isArray(history)) return [];
  const rows: OrderStatusEvent[] = [];
  for (const row of history) {
    if (!row || typeof row !== 'object') continue;
    const toStatus = typeof row.toStatus === 'string' ? row.toStatus : '';
    if (!toStatus || !isKnownOrderStatus(toStatus)) continue;
    rows.push({
      id: typeof row.id === 'string' ? row.id : undefined,
      fromStatus: typeof row.fromStatus === 'string' ? row.fromStatus : null,
      toStatus,
      note: typeof row.note === 'string' && row.note.length > 0 ? row.note : undefined,
      createdAt: typeof row.createdAt === 'string' && row.createdAt.length > 0 ? row.createdAt : undefined,
    });
  }
  return rows;
}

/**
 * Merge the real status-event trail (migration 2005) into the fulfilment
 * tracker, so each step shows when it actually happened — the Amazon/Shopify
 * "Order placed -> Shipped -> Delivered with dates" pattern — instead of only
 * the current position.
 *
 * - On-timeline statuses: the existing stepper, annotated with the earliest
 *   real timestamp per step. "Placed" falls back to the order's createdAt when
 *   the placed event is missing (orders created before migration 2005).
 * - Off-timeline terminal states (cancelled / refund_requested / refunded): a
 *   real event trail of what happened, in order, with notes.
 * - Empty/missing history degrades to the plain tracker; the component renders
 *   its description box only when there is nothing to show at all.
 */
export function buildTrackedTimeline(
  status: OrderStatus,
  placedAt: string | null | undefined,
  history: OrderStatusEvent[] | undefined | null,
  hasPhysicalItems = true,
): TrackedTimelineEntry[] {
  const events = sanitizeHistory(history);
  const step = ORDER_STATUS_META[status].step;

  if (step === null) {
    return events.map((event, index) => {
      const toStatus = event.toStatus as string;
      // Keep the stepper's vocabulary (e.g. "Placed", not "Pending") for
      // transitions that live on the fulfilment timeline.
      const label = TIMELINE_STEPS.find((s) => s.key === toStatus)?.label ?? orderStatusMeta(toStatus).label;
      return {
        key: toStatus,
        label,
        state: index === events.length - 1 ? 'current' : 'done',
        at: event.createdAt,
        note: event.note,
      };
    });
  }

  const firstAt = new Map<string, string>();
  const firstNote = new Map<string, string>();
  for (const event of events) {
    const key = event.toStatus as string;
    if (!firstAt.has(key) && event.createdAt) firstAt.set(key, event.createdAt);
    if (!firstNote.has(key) && event.note) firstNote.set(key, event.note);
  }

  const reached = hasPhysicalItems ? step : Math.max(step, TIMELINE_STEPS.length - 1);
  return TIMELINE_STEPS.map((entry, index) => ({
    ...entry,
    state: (index < reached ? 'done' : index === reached ? 'current' : 'todo') as TimelineEntry['state'],
    at: firstAt.get(entry.key) ?? (entry.key === 'pending' && placedAt ? placedAt : undefined),
    note: firstNote.get(entry.key),
  }));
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
