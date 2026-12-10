export const TERMINAL_ORDER_STATUSES = new Set(['cancelled', 'refunded']);

/**
 * Validates whether a seller can transition an order from `currentStatus` to `nextStatus`.
 * Terminal states (`cancelled`, `refunded`) cannot be reopened via status patch because
 * inventory and promo usage have already been restored.
 */
export function isSellerOrderTransitionAllowed(currentStatus: string, _nextStatus: string): boolean {
  if (TERMINAL_ORDER_STATUSES.has(currentStatus)) {
    return false;
  }
  return true;
}

/**
 * Prevents double-refunding (and double-restocking) an already-refunded return request,
 * or jumping directly from `rejected` to `refunded`.
 */
export function isReturnTransitionAllowed(currentStatus: string, nextStatus: string): boolean {
  if (currentStatus === 'refunded') {
    return false;
  }
  if (currentStatus === 'rejected' && nextStatus === 'refunded') {
    return false;
  }
  return true;
}

/**
 * Resolves the buyer notification link for a B2B quote response using the product slug
 * (not raw UUID, which 404s on the static product route).
 */
export function buildQuoteNotificationLink(productSlug?: string | null): string {
  const clean = typeof productSlug === 'string' ? productSlug.trim() : '';
  return clean ? `/product/${encodeURIComponent(clean)}` : '/orders';
}

export interface RawSellerCustomerOrder {
  customer_id: string;
  status?: string | null;
  total_cents?: number | null;
  created_at: string;
  profiles?:
    | { id?: string; email?: string | null; full_name?: string | null; phone?: string | null }
    | Array<{ id?: string; email?: string | null; full_name?: string | null; phone?: string | null }>
    | null;
}

export interface AggregatedStoreCustomer {
  customerId: string;
  email: string;
  fullName: string;
  phone: string | null;
  ordersCount: number;
  lifetimeSpendCents: number;
  lastOrderAt: string;
}

/**
 * Aggregates customer order metrics per store while excluding cancelled and refunded
 * orders from `lifetimeSpendCents` so gross spend reflects retained revenue.
 */
export function aggregateStoreCustomers(orders: RawSellerCustomerOrder[]): AggregatedStoreCustomer[] {
  const byCustomer = new Map<string, AggregatedStoreCustomer>();

  for (const o of orders) {
    const rawProf = o.profiles;
    const prof = (Array.isArray(rawProf) ? rawProf[0] : rawProf) ?? null;
    const status = String(o.status ?? '').toLowerCase();
    const spendCents = TERMINAL_ORDER_STATUSES.has(status) ? 0 : Number(o.total_cents ?? 0);

    const prev = byCustomer.get(o.customer_id);
    if (prev) {
      prev.ordersCount += 1;
      prev.lifetimeSpendCents += spendCents;
      if (o.created_at > prev.lastOrderAt) {
        prev.lastOrderAt = o.created_at;
      }
    } else {
      byCustomer.set(o.customer_id, {
        customerId: o.customer_id,
        email: String(prof?.email ?? ''),
        fullName: String(prof?.full_name || 'Customer'),
        phone: prof?.phone ?? null,
        ordersCount: 1,
        lifetimeSpendCents: spendCents,
        lastOrderAt: o.created_at,
      });
    }
  }

  return Array.from(byCustomer.values());
}
