'use client';

/**
 * Stores Directory (PRD 3.1): search stores by name/description/products they
 * sell, filter by Category -> Subcategory + min rating, sort by Featured /
 * Top Rated / Most Followed / Best Selling / Newest, pagination.
 */

import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { Reveal } from '@/components/motion/reveal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
import { buildStoresJsonLd, useSeoHead } from '@/lib/seo-head';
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

  // SEO (Backlog #7, 2026-12-07): sync a schema.org/ItemList block to the
  // CURRENT directory results so crawlers see store names, canonical store
  // URLs and ratings instead of the bare static shell. Null while loading so
  // a stale block from a previous filter never lingers. Canonical stays
  // "/stores" (static metadata) — filtered variants intentionally canonicalize
  // to the clean URL; this block only DESCRIBES what the page currently shows.
  useSeoHead({
    jsonLd:
      stores.length > 0
        ? buildStoresJsonLd(stores, {
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
            total: meta?.total,
          })
        : null,
    jsonLdId: 'easyshop-jsonld-stores',
  });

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
      {/* Header band: the H1 is the LCP element on this text-only band, so it
          paints statically from first byte; only the subcopy and search form
          play the entrance (same LCP rule as the homepage hero). */}
      <header className="rounded-2xl bg-ink px-6 py-10 text-white sm:px-10">
        <h1 className="font-display text-[28px] font-semibold tracking-tight sm:text-3xl">Browse All Stores</h1>
        <p
          data-hero
          style={{ '--motion-delay': '90ms' } as React.CSSProperties}
          className="mt-2 max-w-xl text-sm text-zinc-300"
        >
          Every store on the marketplace, independently owned. Search by name, category, or the
          products they sell, then follow your favorites.
        </p>
        <form
          data-hero
          style={{ '--motion-delay': '170ms' } as React.CSSProperties}
          key={params.get('q') ?? ''}
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get('q');
            router.push(buildHref({ q: typeof q === 'string' && q.trim() ? q.trim() : '', page: '' }));
          }}
          className="mt-6 flex max-w-xl gap-2"
        >
          <input
            type="search"
            name="q"
            defaultValue={params.get('q') ?? ''}
            placeholder="Search stores, brands, or products they sell…"
            className="h-11 flex-1 rounded-lg border-0 bg-white px-4 text-sm text-zinc-900 placeholder:text-zinc-500 shadow-sm outline-none focus:ring-2 focus:ring-accent/40"
            aria-label="Search stores"
          />
          <button
            type="submit"
            className="press h-11 shrink-0 rounded-lg bg-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-accent-strong"
          >
            Search
          </button>
        </form>
      </header>

      {/* Sort tabs + Secondary filters (PRD 3.1: Subcategory & Min Rating) */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Sort stores">
          {SORTS.map((s) => {
            const active = (params.get('sort') ?? 'featured') === s.value;
            return (
              <Link
                key={s.value}
                href={buildHref({ sort: s.value, page: '' })}
                className={
                  active
                    ? 'rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white'
                    : 'rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50'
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
              className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-700 outline-none focus:border-ink"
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
            className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-700 outline-none focus:border-ink"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5 &amp; up</option>
            <option value="4">4.0 &amp; up</option>
            <option value="3">3.0 &amp; up</option>
          </select>
          {(params.get('q') || activeCategoryId || activeSubcategoryId || activeMinRating) && (
            <Link
              href="/stores"
              className="text-xs font-medium text-accent hover:text-accent-strong"
            >
              Reset filters
            </Link>
          )}
        </div>
      </div>

      {/* Category chips — PRD 3.5 taxonomy */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Link
          href={buildHref({ categoryId: '', subcategoryId: '', page: '' })}
          className={
            !activeCategoryId
              ? 'rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white'
              : 'rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50'
          }
        >
          All
        </Link>
        {BUSINESS_TAXONOMY.map((c) => {
          const active = activeCategoryId === c.id;
          return (
            <Link
              key={c.id}
              href={buildHref({ categoryId: c.id, subcategoryId: '', page: '' })}
              className={
                active
                  ? 'rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white'
                  : 'rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50'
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
            description="No stores match your search yet. New stores open every day — try another category or reset your filters."
          />
        </div>
      )}
      {!loading && !error && stores.length > 0 && (
        <>
          <p className="mt-6 text-sm text-zinc-500">
            {formatCountLabel(meta?.total ?? stores.length, 'store')}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stores.map((store, i) => (
              <Reveal key={store.id} index={i} className="h-full">
                <StoreCard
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
              </Reveal>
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
