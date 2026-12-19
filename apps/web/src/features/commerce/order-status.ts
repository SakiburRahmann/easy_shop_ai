import {
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_STEP,
  TIMELINE_STEPS,
  isKnownOrderStatus,
  type OrderStatus,
  type OrderTimelineState,
} from '@easyshop/shared';

/**
 * Web-presentational view-model on top of the canonical order-lifecycle
 * machine (ARCH-04: vocabulary, predicates, timeline positions and copy live
 * in `@easyshop/shared`; api/web/mobile all read them from there). What stays
 * web-local: status tones, the filter chips, and the tracked-timeline builder
 * that merges the real status-event trail (migration 2005) into the
 * fulfilment stepper.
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
    label: ORDER_STATUS_LABEL.pending,
    tone: 'warning',
    step: ORDER_STATUS_STEP.pending,
    description: ORDER_STATUS_DESCRIPTION.pending,
  },
  confirmed: {
    label: ORDER_STATUS_LABEL.confirmed,
    tone: 'info',
    step: ORDER_STATUS_STEP.confirmed,
    description: ORDER_STATUS_DESCRIPTION.confirmed,
  },
  processing: {
    label: ORDER_STATUS_LABEL.processing,
    tone: 'info',
    step: ORDER_STATUS_STEP.processing,
    description: ORDER_STATUS_DESCRIPTION.processing,
  },
  shipped: {
    label: ORDER_STATUS_LABEL.shipped,
    tone: 'info',
    step: ORDER_STATUS_STEP.shipped,
    description: ORDER_STATUS_DESCRIPTION.shipped,
  },
  delivered: {
    label: ORDER_STATUS_LABEL.delivered,
    tone: 'success',
    step: ORDER_STATUS_STEP.delivered,
    description: ORDER_STATUS_DESCRIPTION.delivered,
  },
  cancelled: {
    label: ORDER_STATUS_LABEL.cancelled,
    tone: 'neutral',
    step: ORDER_STATUS_STEP.cancelled,
    description: ORDER_STATUS_DESCRIPTION.cancelled,
  },
  refund_requested: {
    label: ORDER_STATUS_LABEL.refund_requested,
    tone: 'warning',
    step: ORDER_STATUS_STEP.refund_requested,
    description: ORDER_STATUS_DESCRIPTION.refund_requested,
  },
  refunded: {
    label: ORDER_STATUS_LABEL.refunded,
    tone: 'neutral',
    step: ORDER_STATUS_STEP.refunded,
    description: ORDER_STATUS_DESCRIPTION.refunded,
  },
};

export function orderStatusMeta(status: string): OrderStatusMeta {
  return isKnownOrderStatus(status) ? ORDER_STATUS_META[status] : ORDER_STATUS_META.pending;
}

export interface TimelineEntry {
  key: string;
  label: string;
  state: OrderTimelineState;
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

export const RETURN_STATUS_META: Record<ReturnStatus, { label: string; tone: StatusTone; description: string }> = {
  requested: { label: 'Requested', tone: 'warning', description: 'Waiting for the store to review the request.' },
  approved: { label: 'Approved', tone: 'info', description: 'The store approved the return. Send the item back to receive the refund.' },
  rejected: { label: 'Rejected', tone: 'danger', description: 'The store declined this request.' },
  refunded: { label: 'Refunded', tone: 'success', description: 'The refund was issued.' },
};

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'refunded';

export function returnStatusMeta(status: string): { label: string; tone: StatusTone; description: string } {
  return (RETURN_STATUS_META as Record<string, { label: string; tone: StatusTone; description: string }>)[status] ?? {
    label: status,
    tone: 'neutral',
    description: '',
  };
}

export const ORDER_STATUS_FILTERS: Array<{ key: string; label: string; statuses: OrderStatus[] }> = [
  { key: 'all', label: 'All', statuses: [] },
  { key: 'open', label: 'In progress', statuses: ['pending', 'confirmed', 'processing'] },
  { key: 'shipped', label: 'Shipped', statuses: ['shipped'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'returns', label: 'Returns & refunds', statuses: ['refund_requested', 'refunded'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];
