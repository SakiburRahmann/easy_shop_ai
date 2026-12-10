/**
 * /compare resilience contract (pure, node-testable).
 *
 * GET /products/compare silently DROPS ids that no longer resolve to an
 * active product (deleted/archived product, or a product whose store went
 * draft/suspended — the stores!inner guard). A raw selection therefore comes
 * back SHORTER than what the user picked, and the only honest response is to
 * prune the dead ids (so they cannot rot in localStorage forever) and SAY SO
 * — the Amazon compare pattern — instead of showing a misleading "1 product
 * selected" / "No products selected" state.
 */

/** Ids the user requested that the server did not return (order preserved). */
export function missingCompareIds(
  requested: ReadonlyArray<string>,
  returned: ReadonlyArray<{ id: string }>,
): string[] {
  const returnedIds = new Set(returned.map((p) => p.id));
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const id of requested) {
    if (!returnedIds.has(id) && !seen.has(id)) {
      seen.add(id);
      missing.push(id);
    }
  }
  return missing;
}

/** Selection after pruning dead ids (healthy ids keep their order). */
export function pruneCompareIds(
  requested: ReadonlyArray<string>,
  missing: ReadonlyArray<string>,
): string[] {
  const dead = new Set(missing);
  return requested.filter((id) => !dead.has(id));
}

/**
 * Reorder API results to match the user's selection order: the endpoint has
 * no explicit ORDER BY, so PostgREST row order is not the order the user
 * picked products in. Columns follow the selection, like Amazon's compare.
 */
export function orderCompareProducts<T extends { id: string }>(
  requested: ReadonlyArray<string>,
  returned: ReadonlyArray<T>,
): T[] {
  const byId = new Map(returned.map((p) => [p.id, p] as const));
  const seen = new Set<string>();
  const ordered: T[] = [];
  for (const id of requested) {
    const product = byId.get(id);
    if (product && !seen.has(id)) {
      seen.add(id);
      ordered.push(product);
    }
  }
  return ordered;
}

/** Notice copy for pruned items (count-aware pluralization). */
export function unavailableCompareNotice(missingCount: number): string {
  if (missingCount <= 0) return '';
  return missingCount === 1
    ? '1 item in your comparison is no longer available and was removed.'
    : `${missingCount} items in your comparison are no longer available and were removed.`;
}

/** Notice copy for the single-selected-product path when its fetch fails. */
export const SINGLE_SELECT_UNAVAILABLE_NOTICE =
  'The product you selected is no longer available. Browse the catalog to pick another one.';
