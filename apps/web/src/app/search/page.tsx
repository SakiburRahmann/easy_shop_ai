'use client';

/**
 * Marketplace search (PRD 3.1): multi-facet filtering (category, subcategory,
 * price range, rating, fulfillment type, sort) + pagination. Client-side data
 * via GET /products (static export, no server rendering).
 */

import { ProductCard } from '@/components/product-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';
import type { PaginatedMeta } from '@/lib/api-client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

export default function SearchPage() {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [items, setItems] = useState<ProductDTO[]>([]);
  const [meta, setMeta] = useState<PaginatedMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState(params.get('categoryId') ?? '');

  useEffect(() => {
    setSelectedCategory(params.get('categoryId') ?? '');
  }, [params]);

  const query = {
    q: params.get('q') ?? undefined,
    categoryId: params.get('categoryId') ?? undefined,
    subcategoryId: params.get('subcategoryId') ?? undefined,
    fulfillmentType: params.get('fulfillmentType') ?? undefined,
    minPriceCents: params.get('minPriceCents') ?? undefined,
    maxPriceCents: params.get('maxPriceCents') ?? undefined,
    minRating: params.get('minRating') ?? undefined,
    sort: params.get('sort') ?? 'relevance',
    page: params.get('page') ?? '1',
    limit: '24',
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet<ProductDTO[]>('/products', query)
      .then(({ data, meta }) => {
        setItems(data);
        setMeta(meta ?? null);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Search is temporarily unavailable.'),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString()]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const sp = new URLSearchParams();
    for (const [k, v] of fd.entries()) {
      if (typeof v !== 'string' || !v.trim()) continue;
      if (k === 'minPriceUsd') {
        const cents = Math.round(Number(v) * 100);
        if (Number.isFinite(cents) && cents >= 0) sp.set('minPriceCents', String(cents));
      } else if (k === 'maxPriceUsd') {
        const cents = Math.round(Number(v) * 100);
        if (Number.isFinite(cents) && cents >= 0) sp.set('maxPriceCents', String(cents));
      } else {
        sp.set(k, v.trim());
      }
    }
    router.push(`/search?${sp.toString()}`);
  }

  const minPriceUsdDefault = params.get('minPriceCents')
    ? String(Math.round(Number(params.get('minPriceCents')) / 100))
    : '';
  const maxPriceUsdDefault = params.get('maxPriceCents')
    ? String(Math.round(Number(params.get('maxPriceCents')) / 100))
    : '';

  return (
    <div className="py-6">
      <h1 className="text-2xl font-bold text-zinc-900">
        {params.get('q') ? `Results for “${params.get('q')}”` : 'Search the marketplace'}
      </h1>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5">
          <form onSubmit={applyFilters} className="space-y-5">
            <input type="hidden" name="q" value={params.get('q') ?? ''} />
            <div>
              <label htmlFor="categoryId" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Category
              </label>
              <select
                id="categoryId"
                name="categoryId"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">All categories</option>
                {BUSINESS_TAXONOMY.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="subcategoryId" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Subcategory
              </label>
              <select
                id="subcategoryId"
                name="subcategoryId"
                defaultValue={params.get('subcategoryId') ?? ''}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">All subcategories</option>
                {BUSINESS_TAXONOMY.find((c) => c.id === selectedCategory)?.subcategories.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="fulfillmentType" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Product type
              </label>
              <select
                id="fulfillmentType"
                name="fulfillmentType"
                defaultValue={params.get('fulfillmentType') ?? ''}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">All types</option>
                <option value="physical">Physical products</option>
                <option value="digital">Digital downloads</option>
                <option value="service">Bookable services</option>
              </select>
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-zinc-700">Price range (USD)</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  name="minPriceUsd"
                  min={0}
                  step={1}
                  placeholder="Min ($)"
                  defaultValue={minPriceUsdDefault}
                  className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
                  aria-label="Minimum price in USD"
                />
                <input
                  type="number"
                  name="maxPriceUsd"
                  min={0}
                  step={1}
                  placeholder="Max ($)"
                  defaultValue={maxPriceUsdDefault}
                  className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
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
                defaultValue={params.get('minRating') ?? ''}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">Any rating</option>
                <option value="4.5">4.5 & up</option>
                <option value="4">4 & up</option>
                <option value="3">3 & up</option>
              </select>
            </div>
            <div>
              <label htmlFor="sort" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Sort by
              </label>
              <select
                id="sort"
                name="sort"
                defaultValue={params.get('sort') ?? 'relevance'}
                className="h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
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
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Apply filters
            </button>
            <Link href="/search" className="block text-center text-sm text-zinc-500 hover:text-zinc-700">
              Clear all
            </Link>
          </form>
        </aside>

        <div>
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
              <p className="mb-4 text-sm text-zinc-500">{meta?.total ?? items.length} products found</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {items.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              {(meta?.totalPages ?? 1) > 1 && (
                <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
                  {Number(query.page) > 1 && (
                    <Link
                      href={pageHref(Number(query.page) - 1)}
                      className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
                    >
                      ← Previous
                    </Link>
                  )}
                  <span className="text-sm text-zinc-500">
                    Page {query.page} of {meta?.totalPages ?? 1}
                  </span>
                  {Number(query.page) < (meta?.totalPages ?? 1) && (
                    <Link
                      href={pageHref(Number(query.page) + 1)}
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
  { value: 'top_rated', label: 'Highest rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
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
