/**
 * G1-SHARED ARCH-05 — canonical seller lead-pipeline contract.
 *
 * ONE home for the lead status enum + tap-advance transition that previously
 * lived only in `apps/mobile/src/lib/seller-lead-flow.ts` (tests asserting
 * "matches the server enum") while `apps/api/src/routes/seller.ts` hand-wrote
 * the same 4 values in a PATCH z.enum and web's CustomersLeadsModule
 * hand-wrote the same tuple in JSX. Promoting it means the API schema, the
 * web CRM picker and the mobile pipeline walk are the SAME values by
 * construction — a new status lands once, everywhere.
 */

export type SellerLeadStatus = 'new' | 'contacted' | 'converted' | 'archived';

/** Const tuple so `z.enum(SELLER_LEAD_STATUSES)` keeps the literal value types. */
export const SELLER_LEAD_STATUSES = [
  'new',
  'contacted',
  'converted',
  'archived',
] as const;

/**
 * The dashboard tap action advances a lead one step along the pipeline and
 * wraps archived back to new (re-open). Unknown/legacy statuses start the
 * pipeline from the beginning. Case-sensitive like the API enum — 'NEW' is
 * NOT a status the API accepts, so it must not be treated as 'new'.
 */
export function nextLeadStatus(current: string | null | undefined): SellerLeadStatus {
  const idx = SELLER_LEAD_STATUSES.indexOf((current ?? '') as SellerLeadStatus);
  if (idx === -1) return 'new';
  return SELLER_LEAD_STATUSES[(idx + 1) % SELLER_LEAD_STATUSES.length]!;
}
