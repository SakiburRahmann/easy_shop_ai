import type { CartDTO } from '@easyshop/shared';

/**
 * Validate a cart-mutation response payload before trusting it as cart state.
 *
 * POST /cart/items, PATCH /cart/items/:id and DELETE /cart/items/:id all return
 * the full updated CartDTO. Consuming that response directly removes a redundant
 * GET /cart round trip (~0.5-0.8s on production) from every cart action.
 *
 * Returns the CartDTO when the payload looks complete, null otherwise — callers
 * fall back to refreshCart() when null so a malformed payload can never blank
 * out real cart state.
 */
export function asCartDTO(data: unknown): CartDTO | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<CartDTO>;
  if (!Array.isArray(d.items)) return null;
  if (!d.totals || typeof d.totals.itemCount !== 'number') return null;
  return d as CartDTO;
}

/**
 * Badge count shown while a mutation round-trip is in flight: the authoritative
 * server itemCount plus optimistic bumps that have not been reconciled yet.
 *
 * Optimistic bumps are tracked as a separate integer (not folded into the cart
 * object) so concurrent adds compose correctly and a failed add can never
 * clobber cart state that another in-flight add already reconciled.
 */
export function displayItemCount(authoritativeCount: number, pendingBump: number): number {
  return Math.max(0, Math.trunc(authoritativeCount) + Math.trunc(pendingBump));
}
