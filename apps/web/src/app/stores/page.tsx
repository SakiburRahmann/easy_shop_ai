'use client';

/**
 * Stores Directory (PRD 3.1): search stores by name/description/products they
 * sell, filter by Category -> Subcategory + min rating, sort by Featured /
 * Top Rated / Most Followed / Best Selling / Newest, pagination.
 */

import { StoreCard } from '@/components/store-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

const SORTS = [
  { value: 'featured', label: 'Featured' },
  { value: 'top_rated', label: 'Top Rated' },
  { value: 'most_followed', label: 'Most Followed' },
  { value: 'best_selling', label: 'Best Selling' },
  { value: 'newest', label: 'Newest' },
];

export default function StoresDirectoryPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <DirectoryInner />
    </Suspense>
  );
}

function DirectoryInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [stores, setStores] = useState<StoreDTO[]>([]);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const page = Number(params.get('page') ?? '1') || 1;

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet<StoreDTO[]>('/stores', {
      q: params.get('q') ?? undefined,
      categoryId: params.get('categoryId') ?? undefined,
      subcategoryId: params.get('subcategoryId') ?? undefined,
      minRating: params.get('minRating') ?? undefined,
      sort: params.get('sort') ?? 'featured',
      page: String(page),
      limit: '24',
    })
      .then(({ data, meta }) => {
        setStores(data);
        setMeta(meta ? { total: meta.total, totalPages: meta.totalPages } : null);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'The stores directory is unavailable.'),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString(), page]);

  useEffect(() => {
    void load();
  }, [load]);

  function buildHref(overrides: Record<string, string>) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    return `/stores?${sp.toString()}`;
  }

  return (
    <div className="py-6">
      <header className="rounded-2xl bg-gradient-to-r from-zinc-900 to-zinc-700 px-6 py-10 text-white sm:px-10">
        <h1 className="text-2xl font-bold sm:text-3xl">Browse All Stores</h1>
        <p className="mt-2 max-w-xl text-sm text-zinc-300">
          Every store on the marketplace, independently owned. Search by name, category, or the
          products they sell, then follow your favorites.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get('q');
            router.push(buildHref({ q: typeof q === 'string' && q ? q : '', page: '' }));
          }}
          className="mt-6 flex max-w-xl gap-2"
        >
          <input
            type="search"
            name="q"
            defaultValue={params.get('q') ?? ''}
            placeholder="Search stores, brands, or products they sell…"
            className="h-11 flex-1 rounded-lg border border-white/20 bg-white px-4 text-sm text-zinc-900 placeholder:text-zinc-500 shadow-sm outline-none focus:ring-2 focus:ring-indigo-400"
            aria-label="Search stores"
          />
          <button
            type="submit"
            className="h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            Search
          </button>
        </form>
      </header>

      {/* Sort tabs */}
      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Sort stores">
        {SORTS.map((s) => {
          const active = (params.get('sort') ?? 'featured') === s.value;
          return (
            <Link
              key={s.value}
              href={buildHref({ sort: s.value, page: '' })}
              className={
                active
                  ? 'rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white'
                  : 'rounded-full border border-zinc-300 bg-white px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50'
              }
            >
              {s.label}
            </Link>
          );
        })}
      </nav>

      {/* Category chips — PRD 3.5 taxonomy */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Link
          href={buildHref({ categoryId: '', page: '' })}
          className={
            !params.get('categoryId')
              ? 'rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white'
              : 'rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50'
          }
        >
          All
        </Link>
        {BUSINESS_TAXONOMY.map((c) => {
          const active = params.get('categoryId') === c.id;
          return (
            <Link
              key={c.id}
              href={buildHref({ categoryId: c.id, page: '' })}
              className={
                active
                  ? 'rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white'
                  : 'rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50'
              }
            >
              {c.name}
            </Link>
          );
        })}
      </div>

      {loading && <Skeleton className="mt-8 h-96 w-full" />}
      {!loading && error && (
        <div className="mt-8">
          <ErrorState message={error} />
        </div>
      )}
      {!loading && !error && stores.length === 0 && (
        <div className="mt-8">
          <EmptyState
            title="No stores found"
            description="No stores match your search yet. New stores open every day — try another category or check back soon."
          />
        </div>
      )}
      {!loading && !error && stores.length > 0 && (
        <>
          <p className="mt-6 text-sm text-zinc-500">{meta?.total ?? stores.length} stores</p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
          {(meta?.totalPages ?? 1) > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
              {page > 1 && (
                <Link
                  href={buildHref({ page: String(page - 1) })}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
                >
                  ← Previous
                </Link>
              )}
              <span className="text-sm text-zinc-500">
                Page {page} of {meta?.totalPages ?? 1}
              </span>
              {page < (meta?.totalPages ?? 1) && (
                <Link
                  href={buildHref({ page: String(page + 1) })}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
                >
                  Next →
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
