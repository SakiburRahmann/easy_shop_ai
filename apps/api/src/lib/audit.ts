import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from './errors.js';

/**
 * Append-only audit trail for super-admin mutations (migration 2016
 * admin_action_audit). Every admin mutation must record: who (actor_id from
 * the verified JWT), what (action), on which entity (kind + id), and the
 * before/after capture (details jsonb). Reference surfaces log exactly this —
 * Shopify's admin activity log, Stripe's audit log — because in a
 * multi-admin platform "who changed this and when" is the first question of
 * every incident review.
 *
 * The insert is awaited and a failure is LOUD (DB_ERROR): a mutation that
 * cannot be audited must not silently succeed — the trail is the product
 * here. The table is RLS deny-all for client roles; this helper only ever
 * runs against the admin (service_role) client, which bypasses RLS.
 */
export interface AdminActionEntry {
  /** Authenticated super-admin id (c.get('userId')). */
  actorId: string;
  /** Stable snake_case verb, e.g. 'store.status_update', 'user.role_update'. */
  action: string;
  /** 'store' | 'product' | 'product-review' | 'store-review' | 'qna' | 'user'. */
  entityKind: string;
  /** Row id as a string (uuids today; text column so the trail never breaks on a type change). */
  entityId: string;
  /** From/to captures, batch ids/counts, or any structured context. */
  details: Record<string, unknown>;
}

export async function logAdminAction(
  admin: SupabaseClient,
  entry: AdminActionEntry | AdminActionEntry[],
): Promise<void> {
  const payload = Array.isArray(entry) ? entry : [entry];
  if (payload.length === 0) return;
  const { error } = await admin.from('admin_action_log').insert(
    payload.map((e) => ({
      actor_id: e.actorId,
      action: e.action,
      entity_kind: e.entityKind,
      entity_id: e.entityId,
      details: e.details,
    })),
  );
  if (error) {
    throw new ApiError(500, 'AUDIT_LOG_ERROR', `Failed to record admin action audit entry: ${error.message}`);
  }
}
