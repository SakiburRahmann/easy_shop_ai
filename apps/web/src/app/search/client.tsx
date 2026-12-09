'use client';

/**
 * Marketplace search (PRD 3.1): multi-facet filtering (category, subcategory,
 * brand, price buckets / custom range, rating, fulfillment type, sort) backed
 * live by GET /products + GET /products/facets.
 */

import { ProductCard } from '@/components/product-card';
import { Reveal } from '@/components/motion/reveal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import type { PaginatedMeta } from '@/lib/api-client';
import {
  centsToDollarsInput,
  dollarsInputToCents,
  formatCountLabel,
  formatFacetPriceBucketLabel,
  getCategoryName,
  isSemanticFallbackResults,
} from '@/lib/marketplace-helpers';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { isFacetedSearchQuery } from '@/lib/pages-routing';
import { useSeoHead } from '@/lib/seo-head';

interface ProductFacetsPayload {
  categories: Record<string, number>;
  subcategories: Record<string, number>;
  brands: Array<{ brand: string; count: number }>;
  priceBuckets: Array<{
    label: string;
    minPriceCents: number;
    maxPriceCents: number | null;
    count: number;
  }>;
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="mt-6"><ResultsSkeleton /></div>}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [items, setItems] = useState<ProductDTO[]>([]);
  const [facets, setFacets] = useState<ProductFacetsPayload | null>(null);
  const [meta, setMeta] = useState<PaginatedMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const q = params.get('q') ?? '';

  // SEO (2026-12-08 audit): faceted /search variants must not be indexed —
  // the canonical stays /search (static metadata) while the variant ships
  // `noindex, follow`. The clean /search pins `index, follow` explicitly so
  // an SPA arrival from a noindex route can never inherit it. The hook also
  // reverts its own mutations on unmount, so nothing leaks across routes.
  useSeoHead({
    canonicalPath: '/search',
    robots: isFacetedSearchQuery(params) ? 'noindex, follow' : 'index, follow',
  });

  // Keep the static-shell H1 (owned by page.tsx, outside the Suspense
  // boundary) in sync with the visitor's query after mount.
  useEffect(() => {
    const el = document.getElementById('search-heading');
    if (el) el.textContent = q ? `Results for \u201c${q}\u201d` : 'Search the marketplace';
  }, [q]);

  const paramString = params.toString();
  const [selectedCategory, setSelectedCategory] = useState(params.get('categoryId') ?? '');
  const [selectedSubcategory, setSelectedSubcategory] = useState(params.get('subcategoryId') ?? '');
  const [selectedBrand, setSelectedBrand] = useState(params.get('brand') ?? '');
  const [minDollars, setMinDollars] = useState(centsToDollarsInput(params.get('minPriceCents')));
  const [maxDollars, setMaxDollars] = useState(centsToDollarsInput(params.get('maxPriceCents')));

  useEffect(() => {
    setSelectedCategory(params.get('categoryId') ?? '');
    setSelectedSubcategory(params.get('subcategoryId') ?? '');
    setSelectedBrand(params.get('brand') ?? '');
    setMinDollars(centsToDollarsInput(params.get('minPriceCents')));
    setMaxDollars(centsToDollarsInput(params.get('maxPriceCents')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString]);

  const activeBrand = params.get('brand') ?? undefined;
  const activeFulfillment = params.get('fulfillmentType') ?? undefined;
  const activeMinPriceCents = params.get('minPriceCents') ?? undefined;
  const activeMaxPriceCents = params.get('maxPriceCents') ?? undefined;
  const activeMinRating = params.get('minRating') ?? undefined;
  const activeSort = params.get('sort') ?? 'relevance';
  const activePage = params.get('page') ?? '1';

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const productQuery = {
      q: q || undefined,
      categoryId: params.get('categoryId') ?? undefined,
      subcategoryId: params.get('subcategoryId') ?? undefined,
      brand: activeBrand,
      fulfillmentType: activeFulfillment,
      minPriceCents: activeMinPriceCents,
      maxPriceCents: activeMaxPriceCents,
      minRating: activeMinRating,
      sort: activeSort,
      page: activePage,
      limit: '24',
    };
    const facetQuery = {
      q: q || undefined,
      fulfillmentType: activeFulfillment,
      minPriceCents: activeMinPriceCents,
      maxPriceCents: activeMaxPriceCents,
      minRating: activeMinRating,
    };
    Promise.all([
      apiGet<ProductDTO[]>('/products', productQuery),
      apiGet<ProductFacetsPayload>('/products/facets', facetQuery).catch(() => null),
    ])
      .then(([prodRes, facetRes]) => {
        setItems(prodRes.data);
        setMeta(prodRes.meta ?? null);
        if (facetRes?.data) {
          setFacets(facetRes.data);
        }
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Search is temporarily unavailable.'),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString]);

  useEffect(() => {
    void load();
  }, [load]);

  function pushOverrides(overrides: Record<string, string | null>) {
    const sp = new URLSearchParams(params.toString());
    sp.delete('page');
    for (const [key, val] of Object.entries(overrides)) {
      if (val && val.trim()) sp.set(key, val.trim());
      else sp.delete(key);
    }
    const qs = sp.toString();
    router.push(qs ? `/search?${qs}` : '/search');
  }

  function applyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const sp = new URLSearchParams();
    for (const [k, v] of fd.entries()) {
      if (typeof v !== 'string' || !v.trim()) continue;
      if (k === 'minPriceDollars') {
        const cents = dollarsInputToCents(v);
        if (cents) sp.set('minPriceCents', cents);
      } else if (k === 'maxPriceDollars') {
        const cents = dollarsInputToCents(v);
        if (cents) sp.set('maxPriceCents', cents);
      } else {
        sp.set(k, v.trim());
      }
    }
    const qs = sp.toString();
    router.push(qs ? `/search?${qs}` : '/search');
  }

  const subcategories =
    BUSINESS_TAXONOMY.find((c) => c.id === selectedCategory)?.subcategories ?? [];

  const activeChips: Array<{ label: string; onClear: () => void }> = [];
  if (q) activeChips.push({ label: `Search: “${q}”`, onClear: () => pushOverrides({ q: null }) });
  if (selectedCategory) {
    activeChips.push({
      label: getCategoryName(selectedCategory),
      onClear: () => pushOverrides({ categoryId: null, subcategoryId: null }),
    });
  }
  if (selectedSubcategory) {
    const subName =
      subcategories.find((s) => s.id === selectedSubcategory)?.name ??
      getCategoryName(selectedSubcategory);
    activeChips.push({
      label: subName,
      onClear: () => pushOverrides({ subcategoryId: null }),
    });
  }
  if (activeBrand) {
    activeChips.push({
      label: `Brand: ${activeBrand}`,
      onClear: () => pushOverrides({ brand: null }),
    });
  }
  if (activeFulfillment) {
    activeChips.push({
      label: `Type: ${activeFulfillment}`,
      onClear: () => pushOverrides({ fulfillmentType: null }),
    });
  }
  if (activeMinPriceCents || activeMaxPriceCents) {
    const minStr = activeMinPriceCents ? `$${centsToDollarsInput(activeMinPriceCents)}` : '$0';
    const maxStr = activeMaxPriceCents ? `$${centsToDollarsInput(activeMaxPriceCents)}` : 'any';
    activeChips.push({
      label: `Price: ${minStr} – ${maxStr}`,
      onClear: () => pushOverrides({ minPriceCents: null, maxPriceCents: null }),
    });
  }
  if (activeMinRating) {
    activeChips.push({
      label: `${activeMinRating}+ stars`,
      onClear: () => pushOverrides({ minRating: null }),
    });
  }

  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[270px_1fr]">
      <aside className="rise-in space-y-5 self-start rounded-xl border border-zinc-200 bg-white p-5">
        {/* form already remounts per paramString — tab-fade makes each
            refinement a visible fade-in instead of an invisible swap. */}
        <form key={paramString} onSubmit={applyFilters} className="tab-fade space-y-5">
          <input type="hidden" name="q" value={q} />
          <input type="hidden" name="brand" value={selectedBrand} />

          <div>
            <label htmlFor="categoryId" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Category
            </label>
            <select
              id="categoryId"
              name="categoryId"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setSelectedSubcategory('');
              }}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-ink"
            >
              <option value="">All categories</option>
              {BUSINESS_TAXONOMY.map((c) => {
                const count = facets?.categories?.[c.id];
                return (
                  <option key={c.id} value={c.id}>
                    {c.name}{typeof count === 'number' ? ` (${count})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label htmlFor="subcategoryId" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Subcategory
            </label>
            <select
              id="subcategoryId"
              name="subcategoryId"
              value={selectedSubcategory}
              onChange={(e) => setSelectedSubcategory(e.target.value)}
              disabled={subcategories.length === 0}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-ink disabled:bg-zinc-50 disabled:text-zinc-500"
            >
              <option value="">
                {subcategories.length > 0 ? 'All subcategories' : 'Select a category first'}
              </option>
              {subcategories.map((s) => {
                const count = facets?.subcategories?.[s.id];
                return (
                  <option key={s.id} value={s.id}>
                    {s.name}{typeof count === 'number' ? ` (${count})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {facets && facets.brands.length > 0 && (
            <div>
              <span className="mb-2 block text-sm font-medium text-zinc-700">Brand</span>
              <div className="flex flex-wrap gap-1.5">
                {facets.brands.map((entry) => {
                  const isActive =
                    activeBrand?.toLowerCase() === entry.brand.toLowerCase();
                  return (
                    <button
                      key={entry.brand}
                      type="button"
                      onClick={() =>
                        pushOverrides({ brand: isActive ? null : entry.brand })
                      }
                      aria-pressed={isActive}
                      className={
                        isActive
                          ? 'rounded-lg border border-ink bg-ink px-2.5 py-1 text-xs font-medium text-white'
                          : 'rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-400'
                      }
                    >
                      {entry.brand}{' '}
                      <span className={isActive ? 'text-zinc-300 tabular-nums' : 'text-zinc-500 tabular-nums'}>
                        ({entry.count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="fulfillmentType" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Product type
            </label>
            <select
              id="fulfillmentType"
              name="fulfillmentType"
              defaultValue={activeFulfillment ?? ''}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-ink"
            >
              <option value="">All types</option>
              <option value="physical">Physical products</option>
              <option value="digital">Digital downloads</option>
              <option value="service">Bookable services</option>
            </select>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-zinc-700">Price range (USD)</span>
            {facets && facets.priceBuckets.some((b) => b.count > 0) && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {facets.priceBuckets
                  .filter((b) => b.count > 0)
                  .map((b) => {
                    const isBucketActive =
                      activeMinPriceCents === String(b.minPriceCents) &&
                      (b.maxPriceCents === null
                        ? !activeMaxPriceCents
                        : activeMaxPriceCents === String(b.maxPriceCents));
                    return (
                      <button
                        key={b.label}
                        type="button"
                        aria-pressed={isBucketActive}
                        onClick={() =>
                          pushOverrides(
                            isBucketActive
                              ? { minPriceCents: null, maxPriceCents: null }
                              : {
                                  minPriceCents: String(b.minPriceCents),
                                  maxPriceCents:
                                    b.maxPriceCents !== null ? String(b.maxPriceCents) : null,
                                },
                          )
                        }
                        className={
                          isBucketActive
                            ? 'rounded-lg border border-ink bg-ink px-2 py-1 text-xs font-medium text-white tabular-nums'
                            : 'rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs text-zinc-700 hover:border-zinc-400 tabular-nums'
                        }
                      >
                        {formatFacetPriceBucketLabel(b)} ({b.count})
                      </button>
                    );
                  })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="number"
                name="minPriceDollars"
                min={0}
                step="0.01"
                placeholder="$ Min"
                value={minDollars}
                onChange={(e) => setMinDollars(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-ink tabular-nums"
                aria-label="Minimum price in USD"
              />
              <input
                type="number"
                name="maxPriceDollars"
                min={0}
                step="0.01"
                placeholder="$ Max"
                value={maxDollars}
                onChange={(e) => setMaxDollars(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-ink tabular-nums"
                aria-label="Maximum price in USD"
              />
            </div>
          </div>

          <div>
            <label htmlFor="minRating" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Minimum rating
            </label>
            <select
              id="minRating"
              name="minRating"
              defaultValue={activeMinRating ?? ''}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-ink"
            >
              <option value="">Any rating</option>
              <option value="4.5">4.5 &amp; up</option>
              <option value="4">4 &amp; up</option>
              <option value="3">3 &amp; up</option>
            </select>
          </div>

          <div>
            <label htmlFor="sort" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Sort by
            </label>
            <select
              id="sort"
              name="sort"
              defaultValue={activeSort}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-ink"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink-strong"
          >
            Apply filters
          </button>
          <Link href="/search" className="block text-center text-sm text-zinc-500 hover:text-accent">
            Clear all
          </Link>
        </form>
      </aside>

      <div>
        {activeChips.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Active filters">
            {activeChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 hover:border-ink"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3 text-zinc-500" aria-hidden />
              </button>
            ))}
          </div>
        )}

        {/* key={loading} remounts the region on every load cycle so the swap
            reads as a deliberate crossfade (240ms, transform/opacity only —
            no CLS): skeleton fades in while fetching, content fades in on
            arrival with the card stagger cascading inside. Same remount-replay
            pattern as the PDP tab panels and the filter form above. */}
        <div key={loading ? 'loading' : 'results'} className="tab-fade">
          {loading && <ResultsSkeleton />}
          {!loading && error && <ErrorState message={error} />}
          {!loading && !error && items.length === 0 && (
            <EmptyState
              title="No products match your filters"
              description="Try removing a filter or searching for something broader — the AI assistant can also help you find what you need."
            />
          )}
          {!loading && !error && items.length > 0 && (
            <div>
              <p className="mb-4 text-sm text-zinc-500 tabular-nums">
                {formatCountLabel(meta?.total ?? items.length, 'product')} found
              </p>
              {isSemanticFallbackResults(q, meta) && (
                <p className="mb-4 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
                  No exact matches for “{q}” — showing the closest matches from across the
                  marketplace. Try a different wording, or ask the AI assistant below.
                </p>
              )}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {items.map((p, i) => (
                  <Reveal key={p.id} index={i} className="h-full">
                    <ProductCard product={p} />
                  </Reveal>
                ))}
              </div>
              {(meta?.totalPages ?? 1) > 1 && (
                <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
                  {Number(activePage) > 1 && (
                    <Link
                      href={pageHref(Number(activePage) - 1)}
                      className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
                    >
                      ← Previous
                    </Link>
                  )}
                  <span className="text-sm text-zinc-500 tabular-nums">
                    Page {activePage} of {meta?.totalPages ?? 1}
                  </span>
                  {Number(activePage) < (meta?.totalPages ?? 1) && (
                    <Link
                      href={pageHref(Number(activePage) + 1)}
                      className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
                    >
                      Next →
                    </Link>
                  )}
                </nav>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  function pageHref(page: number) {
    const sp = new URLSearchParams(params.toString());
    sp.set('page', String(page));
    return `/search?${sp.toString()}`;
  }
}

const SORTS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'newest', label: 'Newest' },
  { value: 'best_selling', label: 'Best selling' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'top_rated', label: 'Highest rated' },
];

function ResultsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="rounded-xl border border-zinc-200 bg-white p-3">
          <Skeleton className="aspect-[4/3] w-full" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}
