'use client';

/**
 * Side-by-side product comparison (PRD 3.1): 2–4 products compared by price,
 * rating, and specs. Selection lives in localStorage; data via GET /products/compare?ids=.
 */

import { EmptyState, Skeleton } from '@/components/ui';
import { availabilityLabel, isProductUnavailable } from '@/features/commerce/catalog-availability';
import { apiGet } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Reveal } from '@/components/motion/reveal';

const COMPARE_KEY = 'esai_compare_v1';
const MAX_COMPARE = 4;

function readIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COMPARE_KEY) ?? '[]') as string[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

export default function ComparePage() {
  const { addItem } = useCart();
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const ids = readIds();
    if (ids.length === 0) {
      setProducts([]);
      setLoading(false);
      return;
    }
    if (ids.length < 2) {
      // Fetch the single selected product via /products/:id so users see what they picked.
      setLoading(true);
      setError(null);
      try {
        const { data } = await apiGet<{ product: ProductDTO }>(`/products/${ids[0]}`);
        setProducts(data.product ? [data.product] : []);
      } catch {
        setProducts([]);
      } finally {
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<{ products: ProductDTO[] }>('/products/compare', {
        ids: ids.join(','),
      });
      setProducts(Array.isArray(data) ? data : (data.products ?? []));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison data unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const handler = () => void load();
    window.addEventListener('esai:compare-changed', handler);
    return () => window.removeEventListener('esai:compare-changed', handler);
  }, [load]);

  function remove(productId: string) {
    const ids = readIds().filter((id) => id !== productId);
    window.localStorage.setItem(COMPARE_KEY, JSON.stringify(ids));
    window.dispatchEvent(new Event('esai:compare-changed'));
  }

  function clearAll() {
    window.localStorage.setItem(COMPARE_KEY, '[]');
    window.dispatchEvent(new Event('esai:compare-changed'));
  }

  async function quickAdd(product: ProductDTO) {
    setActionError(null);
    try {
      await addItem({
        productId: product.id,
        quantity: 1,
        serviceSlot: product.serviceSlots?.[0] ?? null,
      });
      setAddedId(product.id);
      setTimeout(() => setAddedId((cur) => (cur === product.id ? null : cur)), 1800);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add product to cart.');
    }
  }

  if (loading) {
    return (
      <div className="py-6">
        <h1 className="text-2xl font-bold text-zinc-900">Compare products</h1>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-64 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-6">
        <h1 className="text-2xl font-bold text-zinc-900">Compare products</h1>
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      </div>
    );
  }

  if (products.length < 2) {
    return (
      <div className="py-6">
        <h1 className="text-2xl font-bold text-zinc-900">Compare products</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {products.length === 1
            ? `1 product selected (${products[0]!.title}). Pick at least 1 more product to compare side-by-side.`
            : 'Compare 2–4 products side by side by specs, price, and ratings.'}
        </p>
        <div className="mt-6">
          <EmptyState
            title={products.length === 1 ? 'Select one more product' : 'No products selected to compare'}
            description="Click Compare on any product card or product detail page, or ask the AI assistant to compare items for you."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href="/search"
                  className="btn-motion rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
                >
                  Browse products
                </Link>
                {products.length === 1 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Clear selection
                  </button>
                )}
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const allSpecKeys = [...new Set(products.flatMap((p) => Object.keys(p.specs ?? {})))];

  return (
    <div className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Compare products</h1>
          <p className="mt-1 text-sm text-zinc-500">Comparing {products.length} of up to 4 products</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/search" className="text-sm font-medium text-accent hover:text-accent-strong">
            + Add another
          </Link>
          <button
            type="button"
            onClick={clearAll}
            className="text-sm text-zinc-500 hover:text-zinc-800"
          >
            Clear all
          </button>
        </div>
      </div>

      {actionError ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-xs font-medium underline">
            Dismiss
          </button>
        </div>
      ) : null}

  <Reveal>
      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          {/* Table caption (Backlog: /compare a11y) — visually hidden; announces
              the comparison's purpose instead of an undescribed grid. */}
          <caption className="sr-only">
            Side-by-side product comparison: price, rating, type, availability,
            wholesale tiers, brand, and specifications for up to 4 products.
          </caption>
          <thead>
            <tr className="border-b border-zinc-200">
              <th scope="col" className="w-40 p-4 align-top font-medium text-zinc-500">Product</th>
              {products.map((p) => (
                <th key={p.id} scope="col" className="p-4 align-top">
                  <Link href={`/product/${p.slug}`} className="block">
                    <div className="mb-3 aspect-[4/3] overflow-hidden rounded-lg bg-zinc-100">
                      {p.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.images[0]}
                          alt={p.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className={cx(
                            'flex h-full w-full items-center justify-center bg-gradient-to-br text-sm font-bold text-white',
                            gradientFor(p.id),
                          )}
                        >
                          {p.title}
                        </div>
                      )}
                    </div>
                    <span className="line-clamp-2 min-h-[2.5rem] font-semibold text-zinc-900 hover:text-accent">
                      {p.title}
                    </span>
                  </Link>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(p.variants?.length ?? 0) > 0 ? (
                      <Link
                        href={`/product/${p.slug}`}
                        className="btn-motion rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-white hover:bg-ink-strong"
                      >
                        Choose options
                      </Link>
                    ) : p.fulfillmentType === 'service' && !(p.serviceSlots && p.serviceSlots.length > 0) ? (
                      <Link
                        href={`/product/${p.slug}`}
                        className="btn-motion rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-white hover:bg-ink-strong"
                      >
                        Choose slot
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={isProductUnavailable(p)}
                        onClick={() => void quickAdd(p)}
                        className="btn-motion rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-white hover:bg-ink-strong disabled:opacity-50"
                      >
                        {addedId === p.id ? 'Added' : isProductUnavailable(p) ? 'Out of stock' : 'Add to cart'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(p.id)}
                      aria-label={`Remove ${p.title} from comparison`}
                      className="text-xs font-normal text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            <CompareRow label="Price" values={products.map((p) => formatCents(p.priceCents, p.storeCurrency ?? 'USD'))} bold />
            <CompareRow
              label="Rating"
              values={products.map((p) => `${p.ratingAvg.toFixed(1)} / 5 (${p.ratingCount} rating${p.ratingCount === 1 ? '' : 's'})`)}
            />
            <CompareRow label="Type" values={products.map((p) => fulfillmentLabel(p.fulfillmentType))} />
            <CompareRow
              label="Availability"
              values={products.map((p) => availabilityLabel(p))}
            />
            <CompareRow
              label="Wholesale"
              values={products.map((p) =>
                p.wholesaleTiers.length > 0
                  ? `From ${formatCents(Math.min(...p.wholesaleTiers.map((t) => t.unitPriceCents)), p.storeCurrency ?? 'USD')}`
                  : '—',
              )}
            />
            <CompareRow label="Brand" values={products.map((p) => p.brand || '—')} />
            {allSpecKeys.map((k) => (
              <CompareRow key={k} label={k} values={products.map((p) => String(p.specs?.[k] ?? '—'))} />
            ))}
          </tbody>
        </table>
      </div>
  </Reveal>
    </div>
  );
}

function CompareRow({
  label,
  values,
  bold,
}: {
  label: string;
  values: string[];
  bold?: boolean;
}) {
  return (
    <tr>
      <th scope="row" className="bg-zinc-50 p-4 font-medium text-zinc-600">
        {label}
      </th>
      {values.map((v, i) => (
        <td key={i} className={cx('p-4 text-zinc-800 tabular-nums', bold && 'text-base font-bold text-zinc-900')}>
          {v}
        </td>
      ))}
    </tr>
  );
}
