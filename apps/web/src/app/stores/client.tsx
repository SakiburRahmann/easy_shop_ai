'use client';

/**
 * Stores Directory: search stores by name/description/products, filter by
 * category/subcategory and rating, sort, paginate.
 */

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Asterisk, Search, X } from 'lucide-react';
import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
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

const SORT_LABELS: Record<StoreSort, string> = {
  featured: 'Featured',
  top_rated: 'Top rated',
  most_followed: 'Most followed',
  best_selling: 'Best selling',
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
        if (!cancelled) setFollowedIds(new Set((data.stores ?? []).map((s) => s.id)));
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

  const hasFilters = Boolean(urlQuery || activeCategoryId || activeSubcategoryId || activeMinRating);

  return (
    <div className="py-5 pb-16 sm:py-6">
      <header className="relative overflow-hidden rounded-[36px] bg-pine px-6 py-10 text-paper sm:px-10 sm:py-14">
        <div aria-hidden className="bg-dots-light pointer-events-none absolute inset-0 opacity-40" />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -bottom-32 h-[340px] w-[340px] rounded-full bg-ember/30 blur-3xl"
        />
        <div className="relative max-w-3xl">
          <p
            data-hero
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-paper/85"
          >
            <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
            Store directory
          </p>
          <h1
            data-hero
            style={{ '--motion-delay': '60ms' } as React.CSSProperties}
            className="mt-5 font-display text-[44px] leading-[0.95] font-semibold tracking-[-0.03em] text-paper sm:text-[64px]"
          >
            Browse every <em className="font-normal text-butter italic">store.</em>
          </h1>
          <p
            data-hero
            style={{ '--motion-delay': '120ms' } as React.CSSProperties}
            className="mt-5 max-w-xl text-[15px] leading-relaxed text-paper/70"
          >
            Each storefront is independently owned. Search by store name, category, or the
            products they make, then follow the ones you like.
          </p>

          <form
            data-hero
            style={{ '--motion-delay': '170ms' } as React.CSSProperties}
            onSubmit={(e) => {
              e.preventDefault();
              router.push(buildHref({ q: searchDraft.trim(), page: '' }));
            }}
            className="mt-7 flex max-w-xl items-center gap-2 rounded-full bg-paper p-1.5 pl-5 shadow-float focus-within:ring-2 focus-within:ring-butter/70"
          >
            <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
            <input
              type="search"
              name="q"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search stores, brands or products…"
              className="h-11 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink outline-none placeholder:text-muted"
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
            <button
              type="submit"
              className="btn-motion h-11 shrink-0 rounded-full bg-ember px-6 text-sm font-semibold text-white hover:bg-ember-strong"
            >
              Search
            </button>
          </form>
        </div>
      </header>

      <div className="mt-6">
        <nav aria-label="Filter stores by category" className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1">
          <CategoryTab href={buildHref({ categoryId: '', subcategoryId: '', page: '' })} active={!activeCategoryId} label="All stores" />
          {BUSINESS_TAXONOMY.map((c) => (
            <CategoryTab
              key={c.id}
              href={buildHref({ categoryId: c.id, subcategoryId: '', page: '' })}
              active={activeCategoryId === c.id}
              label={c.name}
            />
          ))}
        </nav>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Sort stores" className="no-scrollbar flex items-center gap-1 overflow-x-auto">
          {SORTS.map((s) => {
            const active = activeSort === s.value;
            return (
              <Link
                key={s.value}
                href={buildHref({ sort: s.value, page: '' })}
                aria-current={active ? 'page' : undefined}
                className={`press shrink-0 rounded-full border px-4 py-2 text-[13px] font-medium whitespace-nowrap ${
                  active
                    ? 'border-ink bg-ink text-paper'
                    : 'border-line bg-paper text-ink hover:border-ink'
                }`}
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
              className="h-10 rounded-full border border-line-strong bg-paper px-4 text-[13px] font-medium text-ink outline-none focus:border-ink"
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
            className="h-10 rounded-full border border-line-strong bg-paper px-4 text-[13px] font-medium text-ink outline-none focus:border-ink"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5 and up</option>
            <option value="4">4.0 and up</option>
            <option value="3">3.0 and up</option>
          </select>
          {hasFilters && (
            <Link
              href="/stores"
              className="btn-motion rounded-full border border-line-strong bg-paper px-4 py-2 text-[13px] font-medium text-ink hover:border-ink"
            >
              Clear filters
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
            description="No stores match these filters. Try another category or clear the search."
          />
        </div>
      )}
      {!loading && !error && stores.length > 0 && (
        <>
          <div className="mt-5 flex items-center justify-between text-[13px] text-muted">
            <span className="font-medium tabular-nums">
              {formatCountLabel(meta?.total ?? stores.length, 'store')}
              {activeCategory ? ` in ${activeCategory.name}` : ''}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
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
                  className="btn-motion rounded-full border border-line-strong bg-paper px-5 py-2 text-sm font-medium text-ink hover:border-ink"
                >
                  Previous
                </Link>
              )}
              <span className="text-sm text-muted tabular-nums">
                Page {page} of {meta?.totalPages ?? 1}
              </span>
              {page < (meta?.totalPages ?? 1) && (
                <Link
                  href={buildHref({ page: String(page + 1) })}
                  className="btn-motion rounded-full border border-line-strong bg-paper px-5 py-2 text-sm font-medium text-ink hover:border-ink"
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function CategoryTab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`press inline-flex shrink-0 items-center rounded-full border px-4 py-2 text-sm whitespace-nowrap ${
        active
          ? 'border-ink bg-ink font-semibold text-paper'
          : 'border-line bg-paper text-ink/75 hover:border-ink hover:text-ink'
      }`}
    >
      {label}
    </Link>
  );
}

function StoresDirectoryGridSkeleton() {
  return (
    <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="overflow-hidden rounded-[28px] border border-line bg-paper p-2">
          <Skeleton className="h-36 w-full rounded-[22px]" />
          <div className="p-4 pt-7">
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
    <div className="py-5 pb-16 sm:py-6">
      <Skeleton className="h-72 w-full rounded-[36px]" />
      <StoresDirectoryGridSkeleton />
    </div>
  );
}
