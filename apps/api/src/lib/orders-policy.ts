/**
 * API-specific order rules that are deliberately NOT part of the canonical
 * order-lifecycle state machine (ARCH-04 moved the shared facts to
 * `@easyshop/shared` — vocabulary, cancellable/terminal sets, return
 * eligibility, timeline). What remains here is api-only surface policy:
 * validating an untrusted status filter query param, and clamping the refund
 * amount against the order total.
 */

import { ORDER_STATUS_VALUES } from '@easyshop/shared';

export function isValidOrderStatusFilter(status: unknown): boolean {
  return typeof status === 'string' && (ORDER_STATUS_VALUES as readonly string[]).includes(status);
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
