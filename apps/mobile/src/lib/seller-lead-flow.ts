/**
 * Pure lead-lifecycle contract for the mobile seller dashboard's Customers &
 * Leads tab (web-parity: the web seller dashboard manages lead status via the
 * same PATCH /seller/stores/:storeId/leads/:leadId endpoint).
 */

export type SellerLeadStatus = 'new' | 'contacted' | 'converted' | 'archived';

export const SELLER_LEAD_STATUSES: readonly SellerLeadStatus[] = [
  'new',
  'contacted',
  'converted',
  'archived',
] as const;

/**
 * The dashboard tap action advances a lead one step along the pipeline and
 * wraps archived back to new (re-open). Unknown/legacy statuses start the
 * pipeline from the beginning.
 */
export function nextLeadStatus(current: string | null | undefined): SellerLeadStatus {
  const idx = SELLER_LEAD_STATUSES.indexOf((current ?? '') as SellerLeadStatus);
  if (idx === -1) return 'new';
  return SELLER_LEAD_STATUSES[(idx + 1) % SELLER_LEAD_STATUSES.length]!;
}

export interface SellerCustomerRow {
  customerId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  ordersCount: number;
  lifetimeSpendCents: number;
  lastOrderAt: string;
}

export interface SellerLeadRow {
  id: string;
  name?: string | null;
  email?: string | null;
  subject?: string | null;
  message?: string | null;
  status?: string | null;
  created_at?: string | null;
}

export interface CustomersLeadsPayload {
  customers?: SellerCustomerRow[];
  leads?: SellerLeadRow[];
}
