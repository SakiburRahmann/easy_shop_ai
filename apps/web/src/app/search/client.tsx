'use client';

/**
 * Marketplace search (PRD 3.1): multi-facet filtering (category, subcategory,
 * price range in USD, rating, fulfillment type, sort) + pagination. Client-side
 * data via GET /products (static export, no server rendering).
 */

import { ProductCard } from '@/components/product-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import type { PaginatedMeta } from '@/lib/api-client';
import {
  centsToDollarsInput,
  dollarsInputToCents,
  formatCountLabel,
} from '@/lib/marketplace-helpers';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';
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
  const paramString = params.toString();

  const [selectedCategory, setSelectedCategory] = useState(params.get('categoryId') ?? '');
  const [selectedSubcategory, setSelectedSubcategory] = useState(params.get('subcategoryId') ?? '');

  useEffect(() => {
    setSelectedCategory(params.get('categoryId') ?? '');
    setSelectedSubcategory(params.get('subcategoryId') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString]);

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
  }, [paramString]);

  useEffect(() => {
    void load();
  }, [load]);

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
    router.push(`/search?${sp.toString()}`);
  }

  const subcategories =
    BUSINESS_TAXONOMY.find((c) => c.id === selectedCategory)?.subcategories ?? [];

  return (
    <div className="py-8">
      <div className="border-b border-[#E4E2DC] pb-5">
        <p className="text-xs font-medium tracking-wide text-[#14533C]">Catalog</p>
        <h1 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">
          {params.get('q') ? `Results for “${params.get('q')}”` : 'Search the marketplace'}
        </h1>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-5 self-start rounded-lg border border-[#E4E2DC] bg-white p-5">
          <form key={paramString} onSubmit={applyFilters} className="space-y-4">
            <input type="hidden" name="q" value={params.get('q') ?? ''} />
            <div>
              <label htmlFor="categoryId" className="mb-1.5 block text-xs font-medium text-stone-700">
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
                className="h-9 w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-950"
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
              <label htmlFor="subcategoryId" className="mb-1.5 block text-xs font-medium text-stone-700">
                Subcategory
              </label>
              <select
                id="subcategoryId"
                name="subcategoryId"
                value={selectedSubcategory}
                onChange={(e) => setSelectedSubcategory(e.target.value)}
                disabled={subcategories.length === 0}
                className="h-9 w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-950 disabled:bg-stone-50 disabled:text-stone-400"
              >
                <option value="">
                  {subcategories.length > 0 ? 'All subcategories' : 'Select a category first'}
                </option>
                {subcategories.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="fulfillmentType" className="mb-1.5 block text-xs font-medium text-stone-700">
                Product type
              </label>
              <select
                id="fulfillmentType"
                name="fulfillmentType"
                defaultValue={params.get('fulfillmentType') ?? ''}
                className="h-9 w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-950"
              >
                <option value="">All types</option>
                <option value="physical">Physical products</option>
                <option value="digital">Digital downloads</option>
                <option value="service">Bookable services</option>
              </select>
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-stone-700">Price range (USD)</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  step="1"
                  name="minPriceDollars"
                  defaultValue={centsToDollarsInput(params.get('minPriceCents'))}
                  placeholder="Min $"
                  aria-label="Minimum price in USD"
                  className="font-tabular h-9 w-1/2 rounded-md border border-stone-300 px-3 text-sm outline-none focus:border-stone-950"
                />
                <input
                  type="number"
                  min={0}
                  step="1"
                  name="maxPriceDollars"
                  defaultValue={centsToDollarsInput(params.get('maxPriceCents'))}
                  placeholder="Max $"
                  aria-label="Maximum price in USD"
                  className="font-tabular h-9 w-1/2 rounded-md border border-stone-300 px-3 text-sm outline-none focus:border-stone-950"
                />
              </div>
            </div>
            <div>
              <label htmlFor="minRating" className="mb-1.5 block text-xs font-medium text-stone-700">
                Minimum rating
              </label>
              <select
                id="minRating"
                name="minRating"
                defaultValue={params.get('minRating') ?? ''}
                className="h-9 w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-950"
              >
                <option value="">Any rating</option>
                <option value="4.5">4.5★ &amp; up</option>
                <option value="4">4.0★ &amp; up</option>
                <option value="3">3.0★ &amp; up</option>
              </select>
            </div>
            <div>
              <label htmlFor="sort" className="mb-1.5 block text-xs font-medium text-stone-700">
                Sort by
              </label>
              <select
                id="sort"
                name="sort"
                defaultValue={params.get('sort') ?? 'relevance'}
                className="h-9 w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-950"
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
              className="w-full rounded-md bg-stone-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
            >
              Apply filters
            </button>
            <Link href="/search" className="block text-center text-xs font-medium text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline">
              Clear all filters
            </Link>
          </form>
        </aside>

        <div>
          {loading && <ResultsSkeleton />}
          {!loading && error && <ErrorState message={error} />}
          {!loading && !error && items.length === 0 && (
            <EmptyState
              title="No products match your filters"
              description="Try loosening a filter or searching for a broader keyword."
              action={
                <Link
                  href="/search"
                  className="inline-flex h-9 items-center rounded-md bg-stone-950 px-4 text-xs font-medium text-white hover:bg-stone-800"
                >
                  Reset filters
                </Link>
              }
            />
          )}
          {!loading && !error && items.length > 0 && (
            <div>
              <p className="font-tabular mb-4 text-xs font-medium text-stone-500">
                {formatCountLabel(meta?.total ?? items.length, 'product')} found
              </p>
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-4">
                {items.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              {(meta?.totalPages ?? 1) > 1 && (
                <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
                  {Number(query.page) > 1 && (
                    <Link
                      href={pageHref(Number(query.page) - 1)}
                      className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:border-stone-900"
                    >
                      ← Previous
                    </Link>
                  )}
                  <span className="font-tabular text-sm text-stone-500">
                    Page {query.page} of {meta?.totalPages ?? 1}
                  </span>
                  {Number(query.page) < (meta?.totalPages ?? 1) && (
                    <Link
                      href={pageHref(Number(query.page) + 1)}
                      className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:border-stone-900"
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
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-4">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="rounded-lg border border-[#E4E2DC] bg-white p-3">
          <Skeleton className="aspect-[4/3] w-full" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}
