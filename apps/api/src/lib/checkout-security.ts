import { ApiError } from './errors.js';

/**
 * Namespaces a client-supplied checkout idempotency key with the authenticated
 * customer ID so two different buyers sending the same raw key can never
 * collide on orders' UNIQUE(idempotency_key, store_id) constraint or replay
 * each other's order.
 */
export function scopeCheckoutIdempotencyKey(customerId: string, rawKey: string): string {
  const cleanKey = rawKey.trim();
  const prefix = `${customerId}:`;
  if (cleanKey.startsWith(prefix)) {
    return cleanKey;
  }
  return `${prefix}${cleanKey}`;
}

/**
 * Returns candidate keys for customer-scoped replay lookups so legacy rows
 * stored before customer-namespacing still replay cleanly for their owner
 * (always paired with `.eq('customer_id', userId)`).
 */
export function buildCustomerIdempotencyKeys(customerId: string, rawKey: string): string[] {
  const cleanKey = rawKey.trim();
  const scoped = scopeCheckoutIdempotencyKey(customerId, cleanKey);
  return scoped === cleanKey ? [scoped] : [scoped, cleanKey];
}

/**
 * Defense-in-depth post-RPC ownership guard: fail closed if an order row
 * returned by create_store_order_atomic does not belong to the authenticated
 * customer.
 */
export function assertOrderBelongsToCustomer(
  order: Record<string, unknown>,
  expectedCustomerId: string
): void {
  const actualCustomerId = String(order.customer_id ?? '');
  if (!actualCustomerId || actualCustomerId !== expectedCustomerId) {
    throw new ApiError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'This checkout request key conflicts with another order. Please retry with a fresh checkout.'
    );
  }
}
