/**
 * Order lifecycle rules shared by the customer order routes and the seller
 * dashboard routes, so both agree on which status an order may move to.
 */

export const CANCELLABLE_STATUSES = ['pending', 'confirmed', 'processing'] as const;

export function isCancellableStatus(status: unknown): boolean {
  return (CANCELLABLE_STATUSES as readonly string[]).includes(String(status));
}

export const OPEN_RETURN_STATUSES = ['requested', 'approved'] as const;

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

export const VALID_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refund_requested',
  'refunded',
] as const;

export function isValidOrderStatusFilter(status: unknown): boolean {
  return typeof status === 'string' && (VALID_ORDER_STATUSES as readonly string[]).includes(status);
}

export function isReturnableOrder(
  status: unknown,
  options: { hasPhysicalItems: boolean; paymentStatus: unknown }
):
  | { ok: true }
  | {
      ok: false;
      code: 'RETURN_NOT_ALLOWED' | 'RETURN_ALREADY_REQUESTED' | 'USE_CANCEL_INSTEAD';
      message: string;
    } {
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

export function clampRefundCents(
  orderTotalCents: unknown,
  requestedRefundCents: unknown
): number | null {
  const total = Number(orderTotalCents ?? 0);
  if (!Number.isFinite(total) || total <= 0) return null;
  const maxCents = Math.floor(total);
  if (requestedRefundCents === undefined || requestedRefundCents === null) {
    return maxCents;
  }
  const requested = Number(requestedRefundCents);
  if (!Number.isFinite(requested) || requested <= 0) return null;
  return Math.min(maxCents, Math.floor(requested));
}
