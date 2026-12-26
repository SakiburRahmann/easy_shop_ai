import type { PaginatedMeta } from '@easyshop/shared';

/**
 * Infinite-scroll pagination helpers for mobile list surfaces that follow the
 * /products API contract: `page`/`limit` request params plus the
 * `PaginatedMeta` response envelope (page, limit, total, totalPages).
 *
 * Before this module existed, SearchScreen fetched page 1 with a hardcoded
 * limit and never asked for page 2 — every catalog with more matches than one
 * page was silently truncated for shoppers, even though the server had been
 * returning the pagination envelope all along.
 *
 * Pure functions on purpose: the screen owns fetch/state wiring; these only
 * decide WHAT the next page is and HOW two pages merge.
 */

/** Requested page size for the mobile search grid (server clamps at 50). */
export const SEARCH_PAGE_SIZE = 30;

/**
 * True when the list should keep requesting pages.
 *
 * Conservative by design: no meta, a malformed meta, or a page that returned
 * zero items all read as "nothing more to load" — a broken envelope must never
 * drive an unbounded onEndReached fetch loop.
 */
export function computeHasMore(
  meta: PaginatedMeta | null | undefined,
  receivedCount: number
): boolean {
  if (!meta || receivedCount <= 0) return false;
  const page = Math.max(1, Math.trunc(meta.page) || 1);
  const totalPages = Math.max(1, Math.trunc(meta.totalPages) || 1);
  return page < totalPages;
}

/**
 * Merge the next page into the accumulated list, dropping items already
 * present (offset pagination can replay a row across a page boundary while
 * the catalog shifts between fetches — duplicates would crash React key
 * reconciliation on the 2-column FlatList grid).
 *
 * Returns the merged list and how many items were actually added so callers
 * can stop paging when a page replays entirely (added === 0 with a non-empty
 * page means the offset has drifted past the end).
 */
export function appendPageById<T extends { id: string }>(
  existing: readonly T[],
  incoming: readonly T[]
): { items: T[]; added: number } {
  const seen = new Set<string>();
  for (const item of existing) seen.add(item.id);
  const fresh: T[] = [];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      fresh.push(item);
    }
  }
  if (fresh.length === 0) return { items: [...existing], added: 0 };
  return { items: [...existing, ...fresh], added: fresh.length };
}
