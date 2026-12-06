'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Heart, ShoppingBag } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { apiGet } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { isProductUnavailable } from '@/features/commerce/catalog-availability';
import { errorMessage, getWishlist, removeWishlistEntry } from '@/features/commerce/api';
import { formatMoney, percentOff } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import type { WishlistEntry } from '@/features/commerce/normalize';
import { ProductThumb } from '@/features/commerce/components/cart-parts';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

function WishlistView() {
  const { addItem } = useCart();
  const { data, loading, error, reload, setData } = useResource(getWishlist, []);
  const [hydrated, setHydrated] = useState<Record<string, ProductDTO>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Rows that only carry an id are completed from the public product endpoint.
  useEffect(() => {
    const missing = (data ?? []).filter((entry) => !entry.product && !hydrated[entry.productId]).slice(0, 24);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (entry) => {
        try {
          // The product route answers `{ product, store, … }`.
          const { data } = await apiGet<{ product?: ProductDTO } | ProductDTO>(`/products/${encodeURIComponent(entry.productId)}`);
          const product = data && 'product' in data && data.product ? data.product : (data as ProductDTO | null);
          return product ? ([entry.productId, product] as const) : null;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      setHydrated((current) => {
        const next = { ...current };
        for (const result of results) if (result) next[result[0]] = result[1];
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [data, hydrated]);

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
            <Link href="/" className="rounded-lg bg-stone-950 px-5 py-2.5 text-sm font-medium text-white">
              Discover products
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => {
            const product = entry.product ?? hydrated[entry.productId] ?? null;
            const busy = busyId === entry.productId;
            const productHref = product?.slug ? `/product/${product.slug}` : `/product/${entry.productId}`;
            const storeHref = product?.storeSlug ? `/store/${product.storeSlug}` : null;
            const unavailable = product ? isProductUnavailable(product) : true;
            const off = product ? percentOff(product.priceCents, product.compareAtPriceCents) : 0;
            const currency = product ? (product as { storeCurrency?: string | null }).storeCurrency : undefined;
            return (
              <li key={entry.productId} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-4">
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
                        <span className="font-semibold text-stone-950 tabular-nums">{formatMoney(product.priceCents, currency)}</span>
                        {product.compareAtPriceCents ? (
                          <>
                            <span className="text-xs text-stone-400 line-through tabular-nums">{formatMoney(product.compareAtPriceCents, currency)}</span>
                            {off > 0 ? <Badge tone="danger">{off}% off</Badge> : null}
                          </>
                        ) : null}
                        {unavailable ? <Badge tone="warning">Out of stock</Badge> : null}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-stone-600">This product is no longer available.</p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {product?.fulfillmentType === 'service' ? (
                    <Link
                      href={productHref}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-900 hover:border-stone-500"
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
              </li>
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
