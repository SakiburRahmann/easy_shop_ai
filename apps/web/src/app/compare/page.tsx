'use client';

/**
 * Side-by-side product comparison (PRD 3.1): 2–4 products compared by price,
 * rating, and specs. Selection lives in localStorage (set on the PDP ⇄ button
 * or by Platform AI open_compare actions); data via GET /products/compare?ids=.
 */

import { EmptyState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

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
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const ids = readIds();
    if (ids.length === 0) {
      setProducts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<ProductDTO[]>('/products/compare', { ids: ids.join(',') });
      setProducts(data);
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
        <div className="mt-6">
          <EmptyState
            title={products.length === 0 ? 'Nothing to compare yet' : 'Add one more product'}
            description="Open any product and press the ⇄ Compare button. You can compare 2–4 products side by side."
            action={
              <Link
                href="/search"
                className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Find products
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const rows: { label: string; render: (p: ProductDTO) => React.ReactNode }[] = [
    {
      label: 'Price',
      render: (p) => <span className="font-bold">{formatCents(p.priceCents)}</span>,
    },
    {
      label: 'Rating',
      render: (p) => (
        <span>
          {p.ratingAvg.toFixed(1)} ★ ({p.ratingCount})
        </span>
      ),
    },
    { label: 'Type', render: (p) => <span>{fulfillmentLabel(p.fulfillmentType)}</span> },
    {
      label: 'Availability',
      render: (p) =>
        p.stockQty > 0 ? (
          <span className="text-emerald-700">In stock</span>
        ) : (
          <span className="text-red-600">Out of stock</span>
        ),
    },
    {
      label: 'Wholesale tiers',
      render: (p) =>
        p.wholesaleTiers.length > 0 ? (
          <span>
            Yes — from {formatCents(Math.min(...p.wholesaleTiers.map((t) => t.unitPriceCents)))}
          </span>
        ) : (
          <span>—</span>
        ),
    },
    {
      label: 'Brand',
      render: (p) => p.brand || '—',
    },
    {
      label: 'Top spec',
      render: (p) => {
        const entries = Object.entries(p.specs);
        if (entries.length === 0) return '—';
        const [k, v] = entries[0]!;
        return (
          <span>
            <span className="font-medium">{k}:</span> {v}
          </span>
        );
      },
    },
  ];

  return (
    <div className="py-6">
      <h1 className="text-2xl font-bold text-zinc-900">Compare products</h1>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className="w-32" />
              {products.map((p) => (
                <th key={p.id} className="min-w-[180px] p-3 align-top">
                  <div className="rounded-xl border border-zinc-200 bg-white p-3 text-left">
                    {p.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        className="mb-2 aspect-square w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className={cx('mb-2 aspect-square w-full rounded-lg bg-gradient-to-br', gradientFor(p.id))} />
                    )}
                    <Link
                      href={`/product/${p.slug}`}
                      className="line-clamp-2 text-sm font-semibold text-zinc-900 hover:text-indigo-700"
                    >
                      {p.title}
                    </Link>
                    <button onClick={() => remove(p.id)} className="mt-1.5 text-xs text-red-600 hover:underline">
                      Remove
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-zinc-200">
                <td className="p-3 text-sm font-medium text-zinc-500">{row.label}</td>
                {products.map((p) => (
                  <td key={p.id} className="p-3 text-sm text-zinc-800">
                    {row.render(p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
