/**
 * Pure lead-lifecycle contract for the mobile seller dashboard's Customers &
 * Leads tab (web-parity: the web seller dashboard manages lead status via the
 * same PATCH /seller/stores/:storeId/leads/:leadId endpoint).
 *
 * ARCH-05: the canonical pipeline — `SellerLeadStatus`, `SELLER_LEAD_STATUSES`,
 * `nextLeadStatus` — lives in `@easyshop/shared`
 * (packages/shared/src/lead-flow.ts), which is also what the API's PATCH-lead
 * z.enum consumes now. This module re-exports the shared contract so the
 * screen + parity tests keep their import surface; the mirror implementation
 * that used to live here is deleted, not duplicated.
 */

export {
  SELLER_LEAD_STATUSES,
  nextLeadStatus,
} from '@easyshop/shared';
export type { SellerLeadStatus } from '@easyshop/shared';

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
