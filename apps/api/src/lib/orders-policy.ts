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
