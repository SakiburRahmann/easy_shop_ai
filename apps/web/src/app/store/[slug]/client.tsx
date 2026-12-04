'use client';

/**
 * Store detail client (PRD 3.1): catalog + ratings + the mandatory "Visit
 * Store" jump to the seller's custom-built storefront. Data: GET /stores/:slug.
 * Works under `next dev` (dynamic param) and the static-export SPA rewrite.
 */

import { ProductCard } from '@/components/product-card';
import { EmptyState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

interface StoreDetailPayload {
  store: StoreDTO;
  products: ProductDTO[];
  reviews: { id: string; rating: number; body: string; customerName?: string; createdAt: string }[];
}

function resolveSlug(param: string | undefined): string {
  if (param && param !== 'index') return param;
  if (typeof window === 'undefined') return 'index';
  const parts = window.location.pathname.split('/').filter(Boolean);
  const i = parts.indexOf('store');
  return i >= 0 ? (parts[i + 1] ?? 'index') : 'index';
}

export function StorePageClient() {
  const params = useParams<{ slug: string }>();
  const [data, setData] = useState<StoreDetailPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const slug = resolveSlug(params?.slug);
    if (slug === 'index' || !slug) return;
    let cancelled = false;
    apiGet<StoreDetailPayload>(`/stores/${slug}`)
      .then(({ data }) => !cancelled && setData(data))
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { status?: number }).status;
        if (status === 404) setNotFound(true);
        else setError(err instanceof Error ? err.message : 'Could not load this store.');
      });
    return () => {
      cancelled = true;
    };
  }, [params?.slug]);

  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="text-4xl font-black text-indigo-600">404</p>
        <h1 className="mt-3 text-xl font-bold text-zinc-900">Store not found</h1>
      </div>
    );
  }
  if (error) {
    return (
      <div className="py-10">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="py-6">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="mt-6 h-6 w-40" />
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-64 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const { store, products } = data;

  return (
    <div className="py-6">
      <header className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="relative h-36 bg-gradient-to-r from-indigo-500 to-violet-500">
          {store.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.coverUrl}
              alt={`${store.name} cover`}
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-5">
          <div className="flex items-end gap-4">
            <div className="-mt-8 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-indigo-600 text-xl font-black text-white">
              {store.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={store.logoUrl}
                  alt={`${store.name} logo`}
                  className="h-full w-full object-cover"
                />
              ) : (
                store.name.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-zinc-900">{store.name}</h1>
              <p className="text-sm text-zinc-500">
                {store.ratingAvg.toFixed(1)} ★ ({store.ratingCount}) · {store.productCount} products
                · {store.followerCount} followers
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              href={`/storefront/${store.slug}`}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Visit Store: {store.name}
            </Link>
            <Link
              href={`/store/${store.slug}/chat`}
              className="rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Chat with store
            </Link>
          </div>
        </div>
        <p className="border-t border-zinc-200 px-6 py-4 text-sm text-zinc-600">
          {store.description || store.tagline}
        </p>
      </header>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-zinc-900">Products</h2>
        {products.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Nothing listed yet"
              description="This store hasn't listed products on the marketplace yet — visit the storefront to see what's coming."
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
