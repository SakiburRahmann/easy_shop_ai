'use client';

/**
 * Stores Directory (PRD 3.1): search stores by name/description/products they
 * sell, filter by Category -> Subcategory + min rating, sort by Featured /
 * Top Rated / Most Followed / Best Selling / Newest, pagination.
 */

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { Reveal } from '@/components/motion/reveal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import {
  formatCountLabel,
  normalizePageParam,
  normalizeStoreSort,
  STORE_SORTS,
  type StoreSort,
} from '@/lib/marketplace-helpers';
import { buildStoresJsonLd, useSeoHead } from '@/lib/seo-head';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';

// Values come from marketplace-helpers (STORE_SORTS) — the same allowlist
// used to normalize ?sort= — so the switcher and the API call can never
// drift apart. Labels are UI copy and stay local.
const SORT_LABELS: Record<StoreSort, string> = {
  featured: 'Featured',
  top_rated: 'Top Rated',
  most_followed: 'Most Followed',
  best_selling: 'Best Selling',
  newest: 'Newest',
};
const SORTS = STORE_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));

export default function StoresDirectoryPage() {
  return (
    <Suspense fallback={<StoresDirectorySkeleton />}>
      <DirectoryInner />
    </Suspense>
  );
}

function DirectoryInner() {
  const params = useSearchParams();
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { user } = useAuth();
  const [stores, setStores] = useState<StoreWithPreviews[]>([]);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());

  const urlQuery = params.get('q') ?? '';
  const [searchDraft, setSearchDraft] = useState(urlQuery);

  useEffect(() => {
    setSearchDraft(urlQuery);
  }, [urlQuery]);

  const page = Number(normalizePageParam(params.get('page')));
  const activeSort = normalizeStoreSort(params.get('sort'));
  const activeCategoryId = params.get('categoryId') ?? '';
  const activeCategory = BUSINESS_TAXONOMY.find((c) => c.id === activeCategoryId);
  const activeSubcategoryId = params.get('subcategoryId') ?? '';
  const activeMinRating = params.get('minRating') ?? '';

  const paramString = params.toString();

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet<StoreWithPreviews[]>('/stores', {
      q: params.get('q') ?? undefined,
      categoryId: params.get('categoryId') ?? undefined,
      subcategoryId: params.get('subcategoryId') ?? undefined,
      minRating: params.get('minRating') ?? undefined,
      sort: normalizeStoreSort(params.get('sort')),
      page: String(page),
      limit: '24',
    })
      .then(({ data, meta: responseMeta }) => {
        setStores(data);
        setMeta(
          responseMeta
            ? { total: responseMeta.total, totalPages: responseMeta.totalPages }
            : null,
        );
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'The stores directory is unavailable.'),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString, page]);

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
    const qs = sp.toString();
    return qs ? `/stores?${qs}` : '/stores';
  }

  const hasFilters = Boolean(
    urlQuery || activeCategoryId || activeSubcategoryId || activeMinRating,
  );

  return (
    <div className="py-4 pb-16">
      {/* Header band: the H1 is the LCP element on this text-only band, so it
          paints statically from first byte; subcopy and search form play the entrance. */}
      <header className="relative overflow-hidden rounded-2xl bg-ink px-6 py-6 text-white sm:px-8 sm:py-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-accent/25 blur-3xl"
        />
        <div className="relative max-w-2xl">
          <p className="text-xs font-medium text-accent-border">
            Independent storefronts · Curated marketplace directory
          </p>
          <h1 className="mt-2 font-display text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
            Browse all stores
          </h1>
          <p
            data-hero
            style={{ '--motion-delay': '80ms' } as React.CSSProperties}
            className="mt-2.5 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base"
          >
            Every storefront is independently owned. Search by store name, category, or the
            products they craft, then follow your favorites.
          </p>

          <form
            data-hero
            style={{ '--motion-delay': '150ms' } as React.CSSProperties}
            onSubmit={(e) => {
              e.preventDefault();
              router.push(buildHref({ q: searchDraft.trim(), page: '' }));
            }}
            className="mt-4 flex max-w-xl items-center gap-2"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden
              />
              <input
                type="search"
                name="q"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search stores, brands, or products they sell…"
                className="h-11 w-full rounded-lg border-0 bg-white pr-9 pl-10 text-sm text-zinc-900 placeholder:text-zinc-500 shadow-sm outline-none focus:ring-2 focus:ring-accent"
                aria-label="Search stores"
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft('');
                    if (urlQuery) router.push(buildHref({ q: '', page: '' }));
                  }}
                  aria-label="Clear store search"
                  className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="btn-motion press h-11 shrink-0 rounded-lg bg-accent px-5 text-sm font-semibold text-white whitespace-nowrap hover:bg-accent-strong"
            >
              Search
            </button>
          </form>
        </div>
      </header>

      {/* Single-row scrollable category rail (replaces noisy multi-row pill wrap) */}
      <div className="relative mt-4 border-b border-zinc-200">
        <nav
          aria-label="Filter stores by category"
          className="-mb-px flex items-center gap-1 overflow-x-auto pr-10 pb-0"
        >
          <CategoryTab
            href={buildHref({ categoryId: '', subcategoryId: '', page: '' })}
            active={!activeCategoryId}
            label="All stores"
            reducedMotion={Boolean(prefersReducedMotion)}
          />
          {BUSINESS_TAXONOMY.map((c) => (
            <CategoryTab
              key={c.id}
              href={buildHref({ categoryId: c.id, subcategoryId: '', page: '' })}
              active={activeCategoryId === c.id}
              label={c.name}
              reducedMotion={Boolean(prefersReducedMotion)}
            />
          ))}
        </nav>
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 right-0 bottom-0 w-10 bg-gradient-to-l from-[#fafafa] to-transparent"
        />
      </div>

      {/* Segmented sort switcher + secondary refinements */}
      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <nav
          aria-label="Sort stores"
          className="inline-flex items-center gap-1 overflow-x-auto rounded-lg bg-zinc-100 p-1"
        >
          {SORTS.map((s) => {
            const active = activeSort === s.value;
            return (
              <Link
                key={s.value}
                href={buildHref({ sort: s.value, page: '' })}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 shadow-xs whitespace-nowrap shrink-0'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 whitespace-nowrap shrink-0'
                }
              >
                {s.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            Refine
          </span>
          {activeCategory && activeCategory.subcategories.length > 0 && (
            <select
              aria-label="Filter by subcategory"
              value={activeSubcategoryId}
              onChange={(e) => router.push(buildHref({ subcategoryId: e.target.value, page: '' }))}
              className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 outline-none focus:border-ink"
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
            className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 outline-none focus:border-ink"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5 &amp; up</option>
            <option value="4">4.0 &amp; up</option>
            <option value="3">3.0 &amp; up</option>
          </select>
          {hasFilters && (
            <Link
              href="/stores"
              className="btn-motion rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-accent hover:border-accent-border hover:bg-accent-soft whitespace-nowrap"
            >
              Reset filters
            </Link>
          )}
        </div>
      </div>

      {loading && <StoresDirectoryGridSkeleton />}
      {!loading && error && (
        <div className="mt-8">
          <ErrorState message={error} onRetry={load} />
        </div>
      )}
      {!loading && !error && stores.length === 0 && (
        <div className="mt-8">
          <EmptyState
            title="No stores found"
            description="No stores match your filters yet. Try choosing another category or resetting your search."
          />
        </div>
      )}
      {!loading && !error && stores.length > 0 && (
        <>
          <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
            <span className="tabular-nums font-medium">
              {formatCountLabel(meta?.total ?? stores.length, 'store')}
              {activeCategory ? ` in ${activeCategory.name}` : ''}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                  className="btn-motion rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  ← Previous
                </Link>
              )}
              <span className="text-sm text-zinc-500 tabular-nums">
                Page {page} of {meta?.totalPages ?? 1}
              </span>
              {page < (meta?.totalPages ?? 1) && (
                <Link
                  href={buildHref({ page: String(page + 1) })}
                  className="btn-motion rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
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

function CategoryTab({
  href,
  active,
  label,
  reducedMotion,
}: {
  href: string;
  active: boolean;
  label: string;
  reducedMotion: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={
        active
          ? 'relative inline-flex items-center px-3 py-2.5 text-sm font-semibold text-zinc-950 whitespace-nowrap shrink-0'
          : 'relative inline-flex items-center px-3 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 whitespace-nowrap shrink-0'
      }
    >
      {label}
      {active && (
        <motion.span
          layoutId={reducedMotion ? undefined : 'stores-category-tab-underline'}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-accent"
        />
      )}
    </Link>
  );
}

function StoresDirectoryGridSkeleton() {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <Skeleton className="h-28 w-full rounded-none" />
          <div className="p-4 pt-6">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-2 h-5 w-2/3" />
            <Skeleton className="mt-2 h-3.5 w-full" />
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {[...Array(4)].map((__, j) => (
                <Skeleton key={j} className="aspect-square w-full rounded-md" />
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Skeleton className="h-9 flex-1 rounded-lg" />
              <Skeleton className="h-9 w-20 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function StoresDirectorySkeleton() {
  return (
    <div className="py-4 pb-16">
      <Skeleton className="h-52 w-full rounded-2xl" />
      <StoresDirectoryGridSkeleton />
    </div>
  );
}
