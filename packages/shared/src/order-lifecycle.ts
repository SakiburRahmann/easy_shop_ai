/**
 * Canonical order-lifecycle state machine (ARCH-04, G1-SHARED).
 *
 * The single source of truth for the order status vocabulary and its rules:
 * which statuses exist, which are cancellable / terminal, when a return can
 * be requested, and where a status sits on the fulfilment timeline. Extracted
 * from three parallel hand-maintained encodings that had to be edited in
 * lockstep (api `apps/api/src/lib/orders-policy.ts`, web
 * `apps/web/src/features/commerce/order-status.ts`, mobile
 * `apps/mobile/src/lib/order-progress.ts` — the mobile file's own header
 * admitted it mirrored the web module verbatim).
 *
 * Layering contract (same rule as the PDP wire DTOs / ARCH-03): this module
 * carries the semantic machine plus the copy shared across surfaces. Clients
 * keep their own presentational view-models on top — the web adds status
 * tones, filter chips and the tracked-timeline builder; the api adds its
 * refund clamp and untrusted-filter validation. Anything lifecycle-shaped
 * starts here.
 */

import type { OrderStatus } from './types.js';

// ============================================================================
// VOCABULARY — the 8 statuses an order can be in
// ============================================================================

/** Every order status, in lifecycle order (the DB CHECK constraint's list). */
export const ORDER_STATUS_VALUES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refund_requested',
  'refunded',
] as const satisfies readonly OrderStatus[];

/** Statuses from which the customer (or the store, pre-ship) can still cancel. */
export const CANCELLABLE_ORDER_STATUSES = ['pending', 'confirmed', 'processing'] as const;

/** Statuses whose journey the UI treats as finished. DISPLAY semantics —
 * deliberately NOT the seller transition policy's terminal set (api
 * seller-metrics.ts: `cancelled`/`refunded` only), because a delivered order
 * can still enter the returns flow; unifying the two would regress returns. */
export const TERMINAL_ORDER_STATUSES = ['delivered', 'cancelled', 'refunded'] as const;

/** Statuses a return request can sit in while the store has not resolved it. */
export const OPEN_RETURN_STATUSES = ['requested', 'approved'] as const;

/**
 * Cancel rule, api-shaped: `status` arrives from the DB / request body and is
 * validated as unknown. Order of the checks does not matter — the sets are
 * disjoint by construction.
 */
export function isCancellableOrderStatus(status: unknown): boolean {
  return (CANCELLABLE_ORDER_STATUSES as readonly string[]).includes(String(status));
}

/**
 * Cancel rule, UI-shaped: the typed twin used by components that already hold
 * an `OrderStatus`. Both names deliberately exist so neither surface wraps or
 * renames the other — the FACT lives once, in `CANCELLABLE_ORDER_STATUSES`.
 */
export function canCancelOrder(status: OrderStatus): boolean {
  return isCancellableOrderStatus(status);
}

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return (TERMINAL_ORDER_STATUSES as readonly string[]).includes(status);
}

/**
 * Status an order returns to when its only open return request is rejected.
 * `refund_requested` replaced the original status, so the caller passes the
 * status recorded when the request was made; unknown or closed values fall back
 * to `delivered`.
 */
export function statusAfterReturnRejection(previousStatus: unknown): string {
  const closed = ['refund_requested', 'refunded', 'cancelled'];
  const candidate = typeof previousStatus === 'string' ? previousStatus : '';
  return candidate && !closed.includes(candidate) ? candidate : 'delivered';
}

// ============================================================================
// RETURN ELIGIBILITY — one rule, two shapes
// ============================================================================

export type ReturnEligibility =
  | { ok: true }
  | {
      ok: false;
      code: 'RETURN_NOT_ALLOWED' | 'RETURN_ALREADY_REQUESTED' | 'USE_CANCEL_INSTEAD';
      message: string;
    };

/**
 * Whether an order may open a return request — the structured verdict the api
 * turns into error responses (`RETURN_NOT_ALLOWED` / `RETURN_ALREADY_REQUESTED`
 * / `USE_CANCEL_INSTEAD`).
 */
export function isReturnableOrder(
  status: unknown,
  options: { hasPhysicalItems: boolean; paymentStatus: unknown }
): ReturnEligibility {
  const s = typeof status === 'string' ? status : '';
  const pay = typeof options.paymentStatus === 'string' ? options.paymentStatus : '';

  if (pay === 'refunded' || s === 'refunded' || s === 'cancelled') {
    return {
      ok: false,
      code: 'RETURN_NOT_ALLOWED',
      message: 'A cancelled or refunded order cannot be returned',
    };
  }
  if (s === 'refund_requested') {
    return {
      ok: false,
      code: 'RETURN_ALREADY_REQUESTED',
      message: 'A return request for this order is already open',
    };
  }

  if (options.hasPhysicalItems) {
    if (s === 'shipped' || s === 'delivered') {
      return { ok: true };
    }
    return {
      ok: false,
      code: 'USE_CANCEL_INSTEAD',
      message: 'Cancel unshipped physical orders directly instead of requesting a return',
    };
  }

  if (s === 'confirmed' || s === 'processing' || s === 'delivered') {
    return { ok: true };
  }
  return {
    ok: false,
    code: 'USE_CANCEL_INSTEAD',
    message: 'Unconfirmed orders cannot be returned; cancel the order instead',
  };
}

/**
 * Whether the UI should OFFER the return action — derived from the structured
 * verdict above, not a second hand-maintained copy: the button exists if and
 * only if the api would accept the request. (Both former encodings were
 * verified outcome-equivalent across the full status × physical × payment
 * matrix before this derivation replaced them; the contract tests pin the
 * equivalence so it cannot drift.)
 */
export function canRequestReturn(
  status: unknown,
  options: { hasPhysicalItems: boolean; paymentStatus: unknown }
): boolean {
  return isReturnableOrder(status, options).ok;
}

// ============================================================================
// TIMELINE — where each status sits on the fulfilment tracker
// ============================================================================

/** Position on the fulfilment timeline per status; null for off-timeline
 * states (cancelled / refund_requested / refunded) — those keep the honest
 * badge + description instead of a tracker that lies. */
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

/** Canonical status label (web status badge / future surfaces). */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refund_requested: 'Return requested',
  refunded: 'Refunded',
};

/** One-line honest description per known status. */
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

/** Fulfilment timeline steps, in tracker order ("Placed", not "Pending"). */
export const TIMELINE_STEPS: ReadonlyArray<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

export type OrderTimelineState = 'done' | 'current' | 'todo';

export interface OrderTimelineEntry {
  key: OrderStatus;
  label: string;
  state: OrderTimelineState;
}

export function isKnownOrderStatus(value: string): value is OrderStatus {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_STEP, value);
}

/**
 * Fulfilment progress for an on-timeline status. Orders that never ship
 * (digital downloads, booked services) are shown as delivered once confirmed,
 * so the timeline does not promise a parcel that will never arrive.
 */
export function orderTimeline(status: OrderStatus, hasPhysicalItems = true): OrderTimelineEntry[] {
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
 * Compact progress for an orders list card — the Amazon mini order tracker.
 * Derives the physical-goods question from the order's own items exactly like
 * the detail page does, so the card and the detail page never disagree about
 * whether a parcel is coming. Returns [] for statuses off the timeline
 * (cancelled / refund_requested / refunded) and for unknown runtime statuses:
 * the caller keeps its honest badge and description instead of a tracker that
 * lies.
 */
export function orderListProgress(order: {
  status: string;
  items: ReadonlyArray<{ fulfillmentType?: string | null }>;
}): OrderTimelineEntry[] {
  if (!isKnownOrderStatus(order.status)) return [];
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  return orderTimeline(order.status, hasPhysicalItems);
}
