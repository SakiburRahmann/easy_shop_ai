'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Heart, ShoppingBag } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { apiGet } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { isProductUnavailable } from '@/features/commerce/catalog-availability';
import { errorMessage, getWishlist, removeWishlistEntry } from '@/features/commerce/api';
import { formatMoney, percentOff } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { collectWishlistResults, planWishlistFetch } from '@/features/commerce/wishlist-hydration';
import { Reveal } from '@/components/motion/reveal';
import type { WishlistEntry } from '@/features/commerce/normalize';
import { ProductThumb } from '@/features/commerce/components/cart-parts';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';
import { Skeleton } from '@/components/ui';

function WishlistView() {
  const { addItem } = useCart();
  const { data, loading, error, reload, setData } = useResource(getWishlist, []);
  const [hydrated, setHydrated] = useState<Record<string, ProductDTO>>({});
  const [hydrating, setHydrating] = useState<Set<string>>(new Set());
  // Ids confirmed absent from the catalog this session: they leave the
  // hydration set with no row change, so without this ref the effect would
  // refetch them on every state update and never converge.
  const failedIdsRef = useRef<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Rows that only carry an id are completed in batches of four from the
  // compare endpoint (MKT-03: this used to fire up to 24 individual
  // GET /products/:id requests for one wishlist). A lone row keeps the
  // product route because the compare endpoint requires at least two ids.
  useEffect(() => {
    const entries = data ?? [];
    // Forget failures for rows the shopper removed, so re-adding one retries.
    const present = new Set(entries.map((entry) => entry.productId));
    for (const id of [...failedIdsRef.current]) {
      if (!present.has(id)) failedIdsRef.current.delete(id);
    }
    const missing = planWishlistFetch(entries, {
      hydrated,
      hydrating,
      failedIds: failedIdsRef.current,
    });
    if (missing.length === 0) return;
    // Marking ids in-flight re-renders this effect at once, and React tears
    // this closure down long before the network resolves — so there is
    // deliberately no `cancelled` flag (maintainer review on PR #361: the guard
    // discarded every batch and left id-only rows skeleton-stuck). Late
    // results are safe: the merges below are functional updaters and
    // planWishlistFetch keeps overlapping runs disjoint.
    setHydrating((current) => new Set([...current, ...missing]));
    const chunks: string[][] = [];
    for (let i = 0; i < missing.length; i += 4) chunks.push(missing.slice(i, i + 4));
    void Promise.all(
      chunks.map(async (chunk) => {
        if (chunk.length === 1) {
          // The product route answers `{ product, store, … }`.
          try {
            const { data } = await apiGet<{ product?: ProductDTO } | ProductDTO>(`/products/${encodeURIComponent(chunk[0]!)}`);
            const product = data && 'product' in data && data.product ? data.product : (data as ProductDTO | null);
            return product ? ([chunk[0]!, product] as const) : null;
          } catch {
            return null;
          }
        }
        // The compare route answers `{ products }` and silently drops ids
        // whose product or store is inactive; those rows fall through to the
        // unavailable state below instead of retrying forever.
        try {
          const { data } = await apiGet<{ products?: ProductDTO[] }>('/products/compare', { ids: chunk.join(',') });
          const products = Array.isArray(data) ? data : (data.products ?? []);
          return products.map((product) => [product.id, product] as const);
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      const { found, failedIds } = collectWishlistResults(missing, results);
      for (const [id] of found) failedIdsRef.current.delete(id);
      for (const id of failedIds) failedIdsRef.current.add(id);
      // Functional updaters: a late batch merges into the latest state even
      // when another batch landed first.
      setHydrated((current) => {
        const next = { ...current };
        for (const [id, product] of found) next[id] = product;
        return next;
      });
      // Every id from this batch leaves the in-flight set: found ones are in
      // `hydrated`, absent ones are recorded in failedIdsRef, so both stop
      // rendering skeletons and nothing stalls.
      setHydrating((current) => {
        const next = new Set(current);
        for (const id of missing) next.delete(id);
        return next;
      });
    });
  }, [data, hydrated, hydrating]);

  async function remove(entry: WishlistEntry) {
    setBusyId(entry.productId);
    setNotice(null);
    try {
      await removeWishlistEntry(entry.productId);
      setData((current) => (current ?? []).filter((candidate) => candidate.productId !== entry.productId));
    } catch (err) {
      setNotice(errorMessage(err, 'Could not remove the item.'));
    } finally {
      setBusyId(null);
    }
  }

  async function addToCart(entry: WishlistEntry) {
    setBusyId(entry.productId);
    setNotice(null);
    try {
      await addItem({ productId: entry.productId });
      setNotice(`${entry.product?.title ?? 'Item'} added to your cart.`);
    } catch (err) {
      setNotice(errorMessage(err, 'Could not add the item to the cart.'));
    } finally {
      setBusyId(null);
    }
  }

  const entries = data ?? [];
  return (
    <>
      <PageHeader eyebrow="Account" title="Wishlist" description="Save items from any store and come back to them later." />
      {notice ? (
        <p className="mb-4 rounded-xl bg-stone-100 px-4 py-2 text-sm text-stone-700" role="status" aria-live="polite">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}
      {!loading && entries.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-5 w-5" />}
          title="Your wishlist is empty"
          description="Tap the heart on a product to keep it here."
          action={
            <Link href="/" className="rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white">
              Discover products
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry, idx) => {
            const product = entry.product ?? hydrated[entry.productId] ?? null;
            const rowHydrating = !entry.product && !hydrated[entry.productId] && hydrating.has(entry.productId);
            const busy = busyId === entry.productId;
            const productHref = product?.slug ? `/product/${product.slug}` : `/product/${entry.productId}`;
            const storeHref = product?.storeSlug ? `/store/${product.storeSlug}` : null;
            const unavailable = product ? isProductUnavailable(product) : true;
            const off = product ? percentOff(product.priceCents, product.compareAtPriceCents) : 0;
            return (
              <Reveal key={entry.productId} as="li" index={idx} className="flex flex-col rounded-lg border border-zinc-200 bg-white p-4">
                {product ? (
                  <div className="flex gap-3">
                    <Link href={productHref} className="shrink-0">
                      <ProductThumb images={product.images} title={product.title} className="h-20 w-20" />
                    </Link>
                    <div className="min-w-0">
                      <Link href={productHref} className="block font-medium leading-snug text-stone-950 hover:underline">
                        {product.title}
                      </Link>
                      {storeHref ? (
                        <Link href={storeHref} className="mt-1 block text-xs text-stone-500 hover:text-stone-900 hover:underline">
                          {product.storeName ?? 'View store'}
                        </Link>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-baseline gap-2">
                        <span className="font-semibold text-stone-950 tabular-nums">{formatMoney(product.priceCents, product.storeCurrency)}</span>
                        {product.compareAtPriceCents ? (
                          <>
                            <span className="text-xs text-stone-500 line-through tabular-nums">{formatMoney(product.compareAtPriceCents, product.storeCurrency)}</span>
                            {off > 0 ? <Badge tone="danger">{off}% off</Badge> : null}
                          </>
                        ) : null}
                        {unavailable ? <Badge tone="warning">Out of stock</Badge> : null}
                      </div>
                    </div>
                  </div>
                ) : rowHydrating ? (
                  // Skeleton, not the unavailable text: the row is still being
                  // looked up, so claiming it is gone would flash a lie.
                  <Skeleton className="h-20 w-full" />
                ) : (
                  <p className="text-sm text-stone-600">This product is no longer available.</p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {product?.fulfillmentType === 'service' ? (
                    <Link
                      href={productHref}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-900 hover:border-zinc-500"
                    >
                      Choose time slot
                    </Link>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={!product || unavailable || busy} onClick={() => void addToCart(entry)}>
                      <ShoppingBag className="h-3.5 w-3.5" /> {unavailable ? 'Out of stock' : 'Add to cart'}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" disabled={busy} aria-label={product ? `Remove ${product.title} from wishlist` : 'Remove from wishlist'} onClick={() => void remove(entry)}>
                    Remove
                  </Button>
                </div>
              </Reveal>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function WishlistPage() {
  return (
    <CommercePage>
      <RequireSignedIn title="Sign in to see your wishlist" description="Your wishlist is saved to your account.">
        <WishlistView />
      </RequireSignedIn>
    </CommercePage>
  );
}
