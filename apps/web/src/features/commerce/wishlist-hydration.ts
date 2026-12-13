import type { ProductDTO } from '@easyshop/shared';
import type { WishlistEntry } from './normalize';

export interface WishlistHydrationSnapshot {
  hydrated: Record<string, ProductDTO>;
  hydrating: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
}

/**
 * Pick the id-only wishlist rows that still need a product fetch this run.
 * Pure: rows already known (hydrated), already in flight (hydrating) or
 * confirmed absent this session (failedIds) are excluded, so overlapping
 * effect runs stay disjoint and never double-fetch an id.
 */
export function planWishlistFetch(
  entries: readonly WishlistEntry[],
  snapshot: WishlistHydrationSnapshot,
): string[] {
  return entries
    .filter(
      (entry) =>
        !entry.product &&
        !snapshot.hydrated[entry.productId] &&
        !snapshot.hydrating.has(entry.productId) &&
        !snapshot.failedIds.has(entry.productId),
    )
    .map((entry) => entry.productId)
    .slice(0, 24);
}

export interface WishlistBatchOutcome {
  /** [id, product] pairs the batch resolved. */
  found: Array<readonly [string, ProductDTO]>;
  /** Ids from this batch whose product resolved. */
  foundIds: Set<string>;
  /** Ids from this batch confirmed absent from the catalog this session. */
  failedIds: string[];
}

/** What one chunk fetcher resolves with: a lone-row pair, a compare batch,
 * or null when the request failed. */
export type WishlistChunkResult =
  | readonly [string, ProductDTO]
  | readonly (readonly [string, ProductDTO])[]
  | null;

/**
 * Split one hydration batch's raw results into resolved and absent. Pure.
 *
 * Deliberately cancellation-free (maintainer review on PR #361): React tears the
 * effect down the moment `setHydrating` re-renders it — long before the
 * network resolves — so a `cancelled` guard on these results discarded every
 * batch and left id-only rows as permanent skeletons. The page applies the
 * returned pairs through functional state updaters, which merge into the
 * latest state no matter how many batches land, and `planWishlistFetch`
 * keeps overlapping batches disjoint, so late results are always safe.
 */
export function collectWishlistResults(
  missing: readonly string[],
  results: ReadonlyArray<WishlistChunkResult>,
): WishlistBatchOutcome {
  const found = results
    .flat()
    .filter((row): row is readonly [string, ProductDTO] => row !== null);
  const foundIds = new Set(found.map(([id]) => id));
  const failedIds = missing.filter((id) => !foundIds.has(id));
  return { found, foundIds, failedIds };
}
