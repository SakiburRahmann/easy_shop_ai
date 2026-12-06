'use client';

/**
 * Stores Directory (PRD 3.1): search stores by name/description/products they
 * sell, filter by Category -> Subcategory + min rating, sort by Featured /
 * Top Rated / Most Followed / Best Selling / Newest, pagination.
 */

import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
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
  const { user } = useAuth();
  const [stores, setStores] = useState<StoreWithPreviews[]>([]);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const page = Number(params.get('page') ?? '1') || 1;
  const activeCategoryId = params.get('categoryId') ?? '';
  const activeCategory = BUSINESS_TAXONOMY.find((c) => c.id === activeCategoryId);
  const activeSubcategoryId = params.get('subcategoryId') ?? '';
  const activeMinRating = params.get('minRating') ?? '';

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet<StoreWithPreviews[]>('/stores', {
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

  useEffect(() => {
    if (!user) {
      setFollowedIds(new Set());
      return;
    }
    let cancelled = false;
    apiGet<{ stores: StoreDTO[] }>('/me/following')
      .then(({ data }) => {
        if (!cancelled) {
          setFollowedIds(new Set((data.stores ?? []).map((s) => s.id)));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  function buildHref(overrides: Record<string, string>) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    return `/stores?${sp.toString()}`;
  }

  return (
    <div className="py-8">
      <header className="rounded-lg border border-[#E4E2DC] bg-white px-6 py-8 sm:px-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#14533C]">Storefront Directory</p>
            <h1 className="font-display mt-2 text-3xl font-semibold tracking-tight text-stone-950 sm:text-4xl">
              Independent stores
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">
              Browse verified independent brands by specialty, rating, or catalog items, and follow
              the shops you want to keep up with.
            </p>
          </div>

          <form
            key={params.get('q') ?? ''}
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get('q');
              router.push(buildHref({ q: typeof q === 'string' && q.trim() ? q.trim() : '', page: '' }));
            }}
            className="flex w-full max-w-md gap-2"
          >
            <input
              type="search"
              name="q"
              defaultValue={params.get('q') ?? ''}
              placeholder="Search stores, brands, or products…"
              className="h-10 flex-1 rounded-md border border-stone-300 bg-[#F8F7F4] px-3.5 text-sm text-stone-900 placeholder:text-stone-400 outline-none focus:border-stone-950 focus:bg-white"
              aria-label="Search stores"
            />
            <button
              type="submit"
              className="h-10 shrink-0 rounded-md bg-stone-950 px-4 text-sm font-medium text-white hover:bg-stone-800 whitespace-nowrap"
            >
              Search
            </button>
          </form>
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <nav
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E4E2DC] bg-stone-100 p-1"
          aria-label="Sort stores"
        >
          {SORTS.map((s) => {
            const active = (params.get('sort') ?? 'featured') === s.value;
            return (
              <Link
                key={s.value}
                href={buildHref({ sort: s.value, page: '' })}
                className={
                  active
                    ? 'rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-stone-950 shadow-xs whitespace-nowrap'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-950 whitespace-nowrap'
                }
              >
                {s.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {activeCategory && activeCategory.subcategories.length > 0 && (
            <select
              aria-label="Filter by subcategory"
              value={activeSubcategoryId}
              onChange={(e) => router.push(buildHref({ subcategoryId: e.target.value, page: '' }))}
              className="h-9 rounded-md border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 outline-none focus:border-stone-950"
            >
              <option value="">All subcategories</option>
              {activeCategory.subcategories.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Filter by minimum rating"
            value={activeMinRating}
            onChange={(e) => router.push(buildHref({ minRating: e.target.value, page: '' }))}
            className="h-9 rounded-md border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 outline-none focus:border-stone-950"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5★ &amp; up</option>
            <option value="4">4.0★ &amp; up</option>
            <option value="3">3.0★ &amp; up</option>
          </select>
          {(params.get('q') || activeCategoryId || activeSubcategoryId || activeMinRating) && (
            <Link
              href="/stores"
              className="px-2 text-xs font-medium text-[#14533C] underline-offset-4 hover:underline"
            >
              Reset filters
            </Link>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[#E4E2DC] pb-4">
        <Link
          href={buildHref({ categoryId: '', subcategoryId: '', page: '' })}
          className={
            !activeCategoryId
              ? 'rounded-md bg-stone-950 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap'
              : 'rounded-md border border-[#E4E2DC] bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-stone-400 whitespace-nowrap'
          }
        >
          All categories
        </Link>
        {BUSINESS_TAXONOMY.map((c) => {
          const active = activeCategoryId === c.id;
          return (
            <Link
              key={c.id}
              href={buildHref({ categoryId: c.id, subcategoryId: '', page: '' })}
              className={
                active
                  ? 'rounded-md bg-stone-950 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap'
                  : 'rounded-md border border-[#E4E2DC] bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-stone-400 whitespace-nowrap'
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
            description="No stores match your current filters. Reset filters or try a broader search term."
          />
        </div>
      )}

      {!loading && !error && stores.length > 0 && (
        <>
          <p className="font-tabular mt-6 text-xs font-medium text-stone-500">
            {formatCountLabel(meta?.total ?? stores.length, 'store')}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {stores.map((store) => (
              <StoreCard
                key={store.id}
                store={store}
                initialFollowing={followedIds.has(store.id)}
                onFollowChange={(storeId, following) => {
                  setFollowedIds((prev) => {
                    const next = new Set(prev);
                    if (following) next.add(storeId);
                    else next.delete(storeId);
                    return next;
                  });
                }}
              />
            ))}
          </div>

          {(meta?.totalPages ?? 1) > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
              {page > 1 && (
                <Link
                  href={buildHref({ page: String(page - 1) })}
                  className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:border-stone-900"
                >
                  ← Previous
                </Link>
              )}
              <span className="font-tabular text-sm text-stone-500">
                Page {page} of {meta?.totalPages ?? 1}
              </span>
              {page < (meta?.totalPages ?? 1) && (
                <Link
                  href={buildHref({ page: String(page + 1) })}
                  className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:border-stone-900"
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
