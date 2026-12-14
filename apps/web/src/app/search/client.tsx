'use client';

/**
 * Marketplace search (PRD 3.1): multi-facet filtering (category, subcategory,
 * brand, price buckets / custom range, rating, fulfillment type, sort) backed
 * live by GET /products + GET /products/facets.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { CatalogCard } from '@/components/catalog-card';
import { Reveal } from '@/components/motion/reveal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import type { PaginatedMeta } from '@/lib/api-client';
import { clearSearchFiltersPath, countActiveSearchFilters } from '@/lib/discovery-helpers';
import {
  centsToDollarsInput,
  dollarsInputToCents,
  formatFacetPriceBucketLabel,
  getCategoryName,
  isSemanticFallbackResults,
  normalizeSearchSort,
  SEARCH_SORTS,
} from '@/lib/marketplace-helpers';
import { isFacetedSearchQuery } from '@/lib/pages-routing';
import { cx } from '@/lib/utils';
import { useSeoHead } from '@/lib/seo-head';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';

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

// Sort options live in marketplace-helpers (SEARCH_SORTS) as the single
// source of truth shared with ?sort= URL normalization — the API enum and
// the <select> options can never drift apart.
const SORTS = SEARCH_SORTS;

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="mt-6 pb-12"><ResultsSkeleton /></div>}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const [items, setItems] = useState<ProductDTO[]>([]);
  const [facets, setFacets] = useState<ProductFacetsPayload | null>(null);
  const [meta, setMeta] = useState<PaginatedMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const closeDrawerBtnRef = useRef<HTMLButtonElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpenRef = useRef(false);

  const q = params.get('q') ?? '';

  // SEO (2026-12-08 audit): faceted /search variants must not be indexed —
  // the canonical stays /search (static metadata) while the variant ships
  // `noindex, follow`.
  useSeoHead({
    canonicalPath: '/search',
    robots: isFacetedSearchQuery(params) ? 'noindex, follow' : 'index, follow',
  });

  // Keep the static-shell H1 (owned by page.tsx, outside Suspense) in sync.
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
    setDrawerOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString]);

  useEffect(() => {
    if (!drawerOpen) {
      if (wasDrawerOpenRef.current) filterTriggerRef.current?.focus();
      wasDrawerOpenRef.current = false;
      return;
    }
    wasDrawerOpenRef.current = true;
    closeDrawerBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const activeBrand = params.get('brand') ?? undefined;
  const activeFulfillment = params.get('fulfillmentType') ?? undefined;
  const activeMinPriceCents = params.get('minPriceCents') ?? undefined;
  const activeMaxPriceCents = params.get('maxPriceCents') ?? undefined;
  const activeMinRating = params.get('minRating') ?? undefined;
  // ?sort= hostile/stale values must never reach the API (400 → lying
  // zero-result page). normalizeSearchSort allowlists the API enum and falls
  // back to relevance — server stays authoritative for genuine mismatches.
  const activeSort = normalizeSearchSort(params.get('sort'));
  const activePage = params.get('page') ?? '1';

  // Amazon-style results range ("1-24 of 200") + breadcrumb category label
  // (owner 12-14 17:05Z: the catalog reads like the established platforms).
  const breadcrumbCategory = getCategoryName(params.get('categoryId') ?? undefined);
  const rangeLabel =
    meta && meta.total > 0
      ? `${(meta.page - 1) * meta.limit + 1}-${(meta.page - 1) * meta.limit + items.length} of ${meta.total}`
      : '0';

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
    setDrawerOpen(false);
    const qs = sp.toString();
    router.push(qs ? `/search?${qs}` : '/search');
  }

  const subcategories =
    BUSINESS_TAXONOMY.find((c) => c.id === selectedCategory)?.subcategories ?? [];

  const activeFilterCount = countActiveSearchFilters({
    q,
    categoryId: selectedCategory,
    subcategoryId: selectedSubcategory,
    brand: activeBrand,
    fulfillmentType: activeFulfillment,
    minPriceCents: activeMinPriceCents,
    maxPriceCents: activeMaxPriceCents,
    minRating: activeMinRating,
  });

  // Filters BEYOND the query itself: a zero-result page with only a query is
  // essentially impossible (the API falls back to closest matches), so the
  // one-click "Clear all filters" action matters exactly when these exist.
  const filterCountBeyondQuery =
    activeFilterCount - (q.trim() ? 1 : 0);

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

  function renderFilterForm(idPrefix: string) {
    return (
      <form key={`${idPrefix}-${paramString}`} onSubmit={applyFilters} className="tab-fade space-y-5">
        <input type="hidden" name="q" value={q} />
        <input type="hidden" name="brand" value={selectedBrand} />

        <div>
          <label
            htmlFor={`${idPrefix}-categoryId`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700"
          >
            Category
          </label>
          <select
            id={`${idPrefix}-categoryId`}
            name="categoryId"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setSelectedSubcategory('');
            }}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition-colors focus:border-ink"
          >
            <option value="">All categories</option>
            {BUSINESS_TAXONOMY.map((c) => {
              const count = facets?.categories?.[c.id];
              return (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {typeof count === 'number' ? ` (${count})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-subcategoryId`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700"
          >
            Subcategory
          </label>
          <select
            id={`${idPrefix}-subcategoryId`}
            name="subcategoryId"
            value={selectedSubcategory}
            onChange={(e) => setSelectedSubcategory(e.target.value)}
            disabled={subcategories.length === 0}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition-colors focus:border-ink disabled:bg-zinc-50 disabled:text-zinc-500"
          >
            <option value="">
              {subcategories.length > 0 ? 'All subcategories' : 'Select a category first'}
            </option>
            {subcategories.map((s) => {
              const count = facets?.subcategories?.[s.id];
              return (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {typeof count === 'number' ? ` (${count})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        {facets && facets.brands.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-semibold tracking-wide text-zinc-700">
              Brand
            </span>
            <div className="flex flex-wrap gap-1.5">
              {facets.brands.map((entry) => {
                const isActive = activeBrand?.toLowerCase() === entry.brand.toLowerCase();
                return (
                  <button
                    key={entry.brand}
                    type="button"
                    onClick={() => pushOverrides({ brand: isActive ? null : entry.brand })}
                    aria-pressed={isActive}
                    className={
                      isActive
                        ? 'press rounded-md border border-ink bg-ink px-2.5 py-1 text-xs font-medium text-white'
                        : 'press rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:bg-white'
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
          <label
            htmlFor={`${idPrefix}-fulfillmentType`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700"
          >
            Product type
          </label>
          <select
            id={`${idPrefix}-fulfillmentType`}
            name="fulfillmentType"
            defaultValue={activeFulfillment ?? ''}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition-colors focus:border-ink"
          >
            <option value="">All types</option>
            <option value="physical">Physical products</option>
            <option value="digital">Digital downloads</option>
            <option value="service">Bookable services</option>
          </select>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700">
            Price range (USD)
          </span>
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
                          ? 'press rounded-md border border-ink bg-ink px-2 py-1 text-xs font-medium text-white tabular-nums'
                          : 'press rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs text-zinc-700 hover:border-zinc-400 hover:bg-white tabular-nums'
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
          <label
            htmlFor={`${idPrefix}-minRating`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700"
          >
            Minimum rating
          </label>
          <select
            id={`${idPrefix}-minRating`}
            name="minRating"
            defaultValue={activeMinRating ?? ''}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition-colors focus:border-ink"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5 &amp; up</option>
            <option value="4">4 &amp; up</option>
            <option value="3">3 &amp; up</option>
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-sort`}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-700"
          >
            Sort by
          </label>
          <select
            id={`${idPrefix}-sort`}
            name="sort"
            defaultValue={activeSort}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition-colors focus:border-ink"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="submit"
            className="btn-motion press w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
          >
            Apply filters
          </button>
          {activeFilterCount > 0 && (
            <Link
              href="/search"
              onClick={() => setDrawerOpen(false)}
              className="block py-1 text-center text-xs font-medium text-zinc-500 transition-colors hover:text-accent"
            >
              Clear all filters
            </Link>
          )}
        </div>
      </form>
    );
  }

  return (
    <div className="mt-6 pb-12">
      {/* Mobile filter toolbar (keeps products above the fold on < lg) */}
      <div className="mb-4 flex items-center justify-between gap-2 lg:hidden">
        <button
          ref={filterTriggerRef}
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-controls="mobile-search-filters-drawer"
          className="btn-motion press inline-flex h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm font-medium text-zinc-800 hover:border-ink"
        >
          <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-ink px-1.5 text-[11px] font-semibold text-white tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          <label htmlFor="mobile-quick-sort" className="sr-only">
            Sort results
          </label>
          <select
            id="mobile-quick-sort"
            value={activeSort}
            onChange={(e) => pushOverrides({ sort: e.target.value })}
            className="h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 outline-none focus:border-ink"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile slide-over filter drawer (portaled above sticky header & AI FAB) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {drawerOpen && (
              <div className="fixed inset-0 z-[60] flex lg:hidden">
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setDrawerOpen(false)}
                  className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
                  aria-hidden
                />
                <motion.div
                  id="mobile-search-filters-drawer"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Search filters"
                  initial={prefersReducedMotion ? false : { x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={prefersReducedMotion ? undefined : { x: '-100%' }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 flex h-full w-[min(320px,88vw)] flex-col bg-white shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
                    <h2 className="text-base font-semibold text-zinc-950">Filter catalog</h2>
                    <button
                      ref={closeDrawerBtnRef}
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      aria-label="Close filters"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-5">{renderFilterForm('drawer')}</div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[250px_1fr]">
        {/* Open typographic filter rail (Amazon left-rail pattern): no boxed
            card — facet sections speak for themselves; sticky with its own
            scroll for long facet lists. */}
        <aside className="hidden lg:block lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
          {renderFilterForm('desktop')}
        </aside>

        <div>
          {/* Breadcrumb (Amazon placement: above results, left-aligned) */}
          <nav
            aria-label="Breadcrumb"
            className="mb-3 hidden items-center gap-1.5 text-xs text-zinc-500 lg:flex"
          >
            <Link href="/" className="transition-colors hover:text-accent hover:underline">
              Home
            </Link>
            <ChevronRight className="h-3 w-3 text-zinc-400" aria-hidden />
            <span className="font-medium text-zinc-800">{breadcrumbCategory}</span>
            {activeBrand ? (
              <>
                <ChevronRight className="h-3 w-3 text-zinc-400" aria-hidden />
                <span className="font-medium text-zinc-800">{activeBrand}</span>
              </>
            ) : null}
          </nav>

          {/* Results bar (Amazon toolbar): range count left, sort right, hairline below */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
            <p className="text-sm text-zinc-700 tabular-nums">
              {loading ? 'Updating results…' : `${rangeLabel} results`}
            </p>
            <div className="hidden items-center gap-2 lg:flex">
              <label htmlFor="desktop-quick-sort" className="text-xs font-medium text-zinc-500">
                Sort by:
              </label>
              <select
                id="desktop-quick-sort"
                value={activeSort}
                onChange={(e) => pushOverrides({ sort: e.target.value })}
                className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 outline-none focus:border-ink"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeChips.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Active filters">
              <AnimatePresence initial={false}>
                {activeChips.map((chip) => (
                  <motion.button
                    key={chip.label}
                    layout={!prefersReducedMotion}
                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    type="button"
                    onClick={chip.onClear}
                    className="btn-motion inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 hover:border-ink"
                  >
                    <span>{chip.label}</span>
                    <X className="h-3 w-3 text-zinc-500" aria-hidden />
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
          )}

          <div key={loading ? 'loading' : 'results'} className="tab-fade">
            {loading && <ResultsSkeleton />}
            {!loading && error && <ErrorState message={error} onRetry={load} />}
            {!loading && !error && items.length === 0 && (
              <EmptyState
                title="No products match your filters"
                description="Try removing a filter or searching for something broader — Shop Guide can also help you find what you need."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {filterCountBeyondQuery > 0 && (
                      <button
                        type="button"
                        onClick={() => router.push(clearSearchFiltersPath(q))}
                        className="btn-motion rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
                      >
                        Clear all filters
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
                      className="rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      Ask Shop Guide
                    </button>
                  </div>
                }
              />
            )}
            {!loading && !error && items.length > 0 && (
              <div>
                {isSemanticFallbackResults(q, meta) && (
                  <p className="mb-4 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-700">
                    No exact matches for &ldquo;{q}&rdquo; — showing closest matches from across
                    the marketplace. Try different wording or ask Shop Guide.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
                  {items.map((p, i) => (
                    <Reveal key={p.id} index={i} className="h-full">
                      <CatalogCard product={p} />
                    </Reveal>
                  ))}
                </div>
                {(meta?.totalPages ?? 1) > 1 && (
                  <nav
                    className="mt-8 flex flex-wrap items-center justify-center gap-1.5"
                    aria-label="Pagination"
                  >
                    {Number(activePage) > 1 ? (
                      <Link
                        href={pageHref(Number(activePage) - 1)}
                        className="btn-motion rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                      >
                        ← Previous
                      </Link>
                    ) : (
                      <span
                        aria-disabled="true"
                        className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-400"
                      >
                        ← Previous
                      </span>
                    )}
                    {pageWindow(Number(activePage), meta?.totalPages ?? 1).map((entry, idx) =>
                      entry === 'gap' ? (
                        <span key={`gap-${idx}`} className="px-1.5 text-sm text-zinc-400">
                          …
                        </span>
                      ) : (
                        <Link
                          key={`page-${entry}`}
                          href={pageHref(entry)}
                          aria-current={entry === Number(activePage) ? 'page' : undefined}
                          className={cx(
                            'min-w-9 rounded-lg px-2.5 py-2 text-center text-sm tabular-nums transition-colors',
                            entry === Number(activePage)
                              ? 'bg-accent-soft font-semibold text-accent-strong'
                              : 'font-medium text-zinc-800 hover:bg-zinc-100',
                          )}
                        >
                          {entry}
                        </Link>
                      ),
                    )}
                    {Number(activePage) < (meta?.totalPages ?? 1) ? (
                      <Link
                        href={pageHref(Number(activePage) + 1)}
                        className="btn-motion rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                      >
                        Next →
                      </Link>
                    ) : (
                      <span
                        aria-disabled="true"
                        className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-400"
                      >
                        Next →
                      </span>
                    )}
                  </nav>
                )}
              </div>
            )}
          </div>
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

function pageWindow(current: number, total: number): Array<number | 'gap'> {
  // Amazon-style compact page window: first, last, and the current page ±1,
  // with ellipsis gaps between disjoint runs.
  const nums = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = [...nums]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  let prev = 0;
  for (const n of sorted) {
    if (prev && n - prev > 1) out.push('gap');
    out.push(n);
    prev = n;
  }
  return out;
}

function ResultsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <Skeleton className="aspect-square w-full rounded-none" />
          <div className="p-3.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-2 h-4 w-4/5" />
            <Skeleton className="mt-2.5 h-5 w-24" />
            <Skeleton className="mt-2.5 h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
