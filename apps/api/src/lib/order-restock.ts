export interface OrderRestockItemLike {
  product_id?: unknown;
  variant_id?: unknown;
  quantity?: unknown;
  fulfillment_type?: unknown;
}

export interface PhysicalRestockArg {
  p_product_id: string;
  p_variant_id: string | null;
  p_quantity: number;
}

/** Which flow ran the restock — surfaces in the audit row and log lines. */
export type RestockSource = 'customer_cancel' | 'seller_cancel' | 'return_refund';

export interface RestockRunContext {
  source: RestockSource;
  orderId: string;
  storeId: string;
  /** Authenticated user who triggered the transition — audit `actor_id`. */
  actorId: string;
  /** Store owner notified when restoration fails; `null` skips the notification. */
  storeOwnerUserId: string | null;
}

export interface RestockFailure {
  args: PhysicalRestockArg;
  error: string;
  retried: boolean;
}

export interface RestockOutcome {
  attempted: number;
  restored: number;
  failures: RestockFailure[];
}

/** Supabase-js resolves PostgREST errors to `{ error }`; transport failures reject.
 *  PostgrestFilterBuilder is a thenable, not a native Promise — hence PromiseLike. */
type RpcResult = { data?: unknown; error?: { message?: string } | null };

interface RpcAdminLike {
  rpc(name: string, args: PhysicalRestockArg): PromiseLike<RpcResult>;
  from(table: string): {
    insert(row: Record<string, unknown>): PromiseLike<RpcResult>;
  };
}

/**
 * Only `physical` order items with a finite positive quantity should return
 * stock via `restore_stock_atomic` on order cancel or return refund (SEC-10).
 * Digital downloads and service bookings must not increment physical stock.
 */
export function selectPhysicalRestockArgs(
  items: readonly OrderRestockItemLike[] | null | undefined
): PhysicalRestockArg[] {
  if (!Array.isArray(items)) return [];
  const out: PhysicalRestockArg[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const fulfillment = String(item.fulfillment_type ?? 'physical').trim().toLowerCase();
    if (fulfillment !== 'physical') continue;
    const productId =
      typeof item.product_id === 'string'
        ? item.product_id.trim()
        : String(item.product_id ?? '').trim();
    if (!productId) continue;
    const rawQty = Number(item.quantity ?? 0);
    if (!Number.isFinite(rawQty) || rawQty <= 0) continue;
    const qty = Math.floor(rawQty);
    if (qty <= 0) continue;
    const variantId =
      typeof item.variant_id === 'string' && item.variant_id.trim().length > 0
        ? item.variant_id.trim()
        : null;
    out.push({
      p_product_id: productId,
      p_variant_id: variantId,
      p_quantity: qty,
    });
  }
  return out;
}

function failureDetails(source: RestockSource, storeId: string, failures: RestockFailure[]) {
  return {
    source,
    store_id: storeId,
    failures: failures.map((f) => ({
      product_id: f.args.p_product_id,
      variant_id: f.args.p_variant_id,
      quantity: f.args.p_quantity,
      error: f.error,
    })),
  };
}

/**
 * Restore reserved stock for the physical line items of a cancel/refund flow
 * and make every restoration failure durable + observable (SEC-10 residual).
 *
 * The narrowed SEC-10 residual: the three call sites (customer cancel,
 * seller cancel, return refund) called `admin.rpc('restore_stock_atomic', …)`
 * without inspecting the resolved `{ data, error }` — a Postgres-level failure
 * (deadlock, contention, trigger error) was silently dropped, and thrown
 * transport exceptions were swallowed by an empty catch. Stock silently
 * drifted while the order said "cancelled / refunded".
 *
 * This helper:
 *  1. selects the physical args (same rule as before, via
 *     `selectPhysicalRestockArgs`),
 *  2. retries each failed RPC once immediately — contention with a concurrent
 *     checkout on the same SKU is the common transient case,
 *  3. on persistent failure, records the event three ways instead of
 *     swallowing it:
 *       - structured `console.warn` (Workers observability, filterable),
 *       - append-only `admin_action_log` row (action `order.restock_failure`)
 *         for incident review — service_role insert, RLS deny-all for clients,
 *       - store-owner notification (`inventory_restock_failed`) so inventory
 *         gets reconciled from the seller dashboard.
 *
 * It never throws: the order transition has already committed, so a thrown
 * error here would tell the client the cancel/refund failed when it did not.
 * The compensation writes are awaited, but if the audit/notification insert
 * itself fails the event is logged loudly (console.error) and the outcome
 * still returns — masking a restock failure with a 500 would lose the
 * structured details that make recovery possible.
 */
export async function restockPhysicalItems(
  admin: RpcAdminLike,
  items: readonly OrderRestockItemLike[] | null | undefined,
  context: RestockRunContext,
): Promise<RestockOutcome> {
  const argsList = selectPhysicalRestockArgs(items);
  const outcome: RestockOutcome = { attempted: argsList.length, restored: 0, failures: [] };

  const attempt = async (args: PhysicalRestockArg): Promise<RpcResult> => {
    try {
      return await admin.rpc('restore_stock_atomic', args);
    } catch (exc) {
      return { error: { message: exc instanceof Error ? exc.message : String(exc) } };
    }
  };

  for (const args of argsList) {
    const first = await attempt(args);
    if (!first.error) {
      outcome.restored += 1;
      continue;
    }
    const second = await attempt(args);
    if (!second.error) {
      outcome.restored += 1;
      continue;
    }
    outcome.failures.push({
      args,
      error: String(second.error?.message ?? first.error?.message ?? 'unknown error'),
      retried: true,
    });
  }

  if (outcome.failures.length === 0) return outcome;

  const details = failureDetails(context.source, context.storeId, outcome.failures);
  console.warn(
    JSON.stringify({ event: 'restock_failure', orderId: context.orderId, ...details })
  );

  const { error: auditErr } = await admin.from('admin_action_log').insert({
    actor_id: context.actorId,
    action: 'order.restock_failure',
    entity_kind: 'order',
    entity_id: context.orderId,
    details,
  });
  if (auditErr) {
    console.error(
      JSON.stringify({
        event: 'restock_failure_audit_write_failed',
        orderId: context.orderId,
        error: String(auditErr.message ?? auditErr),
      })
    );
  }

  if (context.storeOwnerUserId) {
    const first = outcome.failures[0];
    if (!first) return outcome;
    const { error: notifErr } = await admin.from('notifications').insert({
      user_id: context.storeOwnerUserId,
      store_id: context.storeId,
      type: 'inventory_restock_failed',
      title: `Stock restore failed for ${outcome.failures.length} item(s) on an order`,
      body:
        `Automatic inventory restoration did not complete (flow: ${context.source}). ` +
        `Please reconcile stock for product ${first.args.p_product_id}` +
        (first.args.p_variant_id ? ` (variant ${first.args.p_variant_id})` : '') +
        ` and any other affected items from your dashboard.`,
      link: `/seller?storeId=${context.storeId}&tab=products`,
      metadata: details,
    });
    if (notifErr) {
      console.error(
        JSON.stringify({
          event: 'restock_failure_notification_write_failed',
          orderId: context.orderId,
          error: String(notifErr.message ?? notifErr),
        })
      );
    }
  }

  return outcome;
}
