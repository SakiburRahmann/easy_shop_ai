/**
 * Paginated-list client contract for screens backed by the API's
 * `PaginatedMeta` envelope (`/products`, `/stores`, `/orders` — all return
 * `meta: { page, limit, total, totalPages }`).
 *
 * Two pure helpers, node-safe so they unit-test under `npx tsx --test`:
 *
 * - `computeHasMore` is deliberately CONSERVATIVE: it returns true only when
 *   the meta is well-formed AND at least one item arrived AND the current
 *   page is below totalPages. A missing/garbage meta or an empty page
 *   terminates pagination — an unbounded onEndReached loop must never be
 *   reachable from bad server data.
 * - `appendPageById` merges a fetched page into the list, dropping rows the
 *   list already holds. Offset pagination can replay a row when the
 *   underlying table shifts between page fetches (insert or delete);
 *   duplicated ids would crash React key reconciliation, so replays are
 *   filtered and a page that adds NOTHING is the caller's signal to stop
 *   (the offset drifted — continuing would loop on dupes forever).
 */

import type { PaginatedMeta } from '@easyshop/shared';

/** Directory/search page size — matches the API clamp and the prior fixed fetch. */
export const STORES_PAGE_SIZE = 30;

/**
 * Orders-list page size — matches the API's default limit for `/orders`, so
 * page 1 renders byte-identical to the pre-pagination fixed fetch; the
 * screen only ADDS the ability to advance past it.
 */
export const ORDERS_PAGE_SIZE = 24;

/**
 * Whether the list can request the next page.
 *
 * True only when: meta exists, is well-formed (finite page/totalPages with
 * totalPages >= 1), at least one item arrived on the current fetch, and
 * `meta.page < meta.totalPages`. Everything else — missing meta, NaN fields,
 * totalPages 0, empty page — returns false.
 */
export function computeHasMore(
  meta: PaginatedMeta | null | undefined,
  receivedCount: number,
): boolean {
  if (!meta || typeof meta !== 'object') return false;
  const { page, totalPages } = meta as { page?: unknown; totalPages?: unknown };
  if (typeof page !== 'number' || !Number.isFinite(page)) return false;
  if (typeof totalPages !== 'number' || !Number.isFinite(totalPages)) return false;
  if (totalPages < 1) return false;
  if (typeof receivedCount !== 'number' || !Number.isFinite(receivedCount)) return false;
  if (receivedCount <= 0) return false;
  return page < totalPages;
}

/**
 * Merge a freshly fetched page into the existing list, preserving order and
 * dropping ids the list already shows. Returns the merged items and how many
 * rows actually joined (`added === 0` ⇒ offset drift ⇒ the caller must stop
 * paginating).
 */
export function appendPageById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
): { items: T[]; added: number } {
  const seen = new Set<string>();
  for (const row of existing) seen.add(row.id);
  const additions: T[] = [];
  for (const row of incoming) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    additions.push(row);
  }
  return { items: [...existing, ...additions], added: additions.length };
}
