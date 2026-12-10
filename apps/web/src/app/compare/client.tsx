'use client';

/**
 * Side-by-side product comparison (PRD 3.1): 2–4 products compared by price,
 * rating, and specs. Selection lives in localStorage (shared compare-storage
 * contract); data via GET /products/compare?ids=.
 *
 * Resilience: the endpoint silently drops ids that no longer resolve to an
 * active product (deleted/archived product, or a product whose store went
 * draft/suspended). The page prunes those dead ids from the selection, keeps
 * the healthy remainder on screen, and says so in a dismissible notice —
 * instead of showing a misleading "1 product selected" state and letting the
 * stale ids rot in localStorage forever (Amazon compare pattern).
 */

import { EmptyState, Skeleton } from '@/components/ui';
import { availabilityLabel, isProductUnavailable } from '@/features/commerce/catalog-availability';
import {
  SINGLE_SELECT_UNAVAILABLE_NOTICE,
  missingCompareIds,
  orderCompareProducts,
  pruneCompareIds,
  unavailableCompareNotice,
} from '@/lib/compare-resilience';
import {
  COMPARE_CHANGED_EVENT,
  clearCompare,
  readCompareIds,
  writeCompareIds,
} from '@/lib/compare-storage';
import { apiGet } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Reveal } from '@/components/motion/reveal';

export default function ComparePage() {
  const { addItem } = useCart();
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  // Events fired by OUR OWN prune/clear writes must not re-trigger load()
  // (the listener exists for external changes: card toggles, other tabs).
  const selfChangeRef = useRef(false);

  const load = useCallback(async () => {
    const requestedIds = readCompareIds();
    if (requestedIds.length === 0) {
      setProducts([]);
      setLoading(false);
      return;
    }
    if (requestedIds.length < 2) {
      // Fetch the single selected product via /products/:id so users see what
      // they picked. A 404 here means the product (or its store) is no longer
      // available — prune it and say so instead of a silent empty state.
      setLoading(true);
      setError(null);
      try {
        const { data } = await apiGet<{ product: ProductDTO }>(`/products/${requestedIds[0]}`);
        setProducts(data.product ? orderCompareProducts(requestedIds, [data.product]) : []);
        if (!data.product) {
          selfChangeRef.current = true;
          writeCompareIds([]);
          setNotice(SINGLE_SELECT_UNAVAILABLE_NOTICE);
        }
      } catch {
        selfChangeRef.current = true;
        writeCompareIds([]);
        setNotice(SINGLE_SELECT_UNAVAILABLE_NOTICE);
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
        ids: requestedIds.join(','),
      });
      const returned = Array.isArray(data) ? data : (data.products ?? []);
      const ordered = orderCompareProducts(requestedIds, returned);
      setProducts(ordered);
      // The server silently drops unavailable ids: prune them from the saved
      // selection and announce it (count-aware copy) instead of letting the
      // user wonder where their product went.
      const missing = missingCompareIds(requestedIds, returned);
      if (missing.length > 0) {
        selfChangeRef.current = true;
        writeCompareIds(pruneCompareIds(requestedIds, missing));
        setNotice(unavailableCompareNotice(missing.length));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison data unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const handler = () => {
      if (selfChangeRef.current) {
        selfChangeRef.current = false;
        return;
      }
      setNotice(null);
      void load();
    };
    window.addEventListener(COMPARE_CHANGED_EVENT, handler);
    return () => window.removeEventListener(COMPARE_CHANGED_EVENT, handler);
  }, [load]);

  function remove(productId: string) {
    writeCompareIds(readCompareIds().filter((id) => id !== productId));
  }

  function clearAll() {
    clearCompare();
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
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          <span>{error}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                clearCompare();
                setError(null);
              }}
              className="text-xs font-medium underline hover:no-underline"
            >
              Clear selection
            </button>
          </div>
        </div>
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
        {notice ? (
          <div
            className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
            role="status"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-medium underline hover:no-underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}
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

  // "Lowest price" chip (Amazon/Google-Shopping compare pattern): only when every
  // compared product shares one currency, so the badge can never compare across FX.
  const sharedCurrency = products[0]?.storeCurrency ?? 'USD';
  const sameCurrency = products.every((p) => (p.storeCurrency ?? 'USD') === sharedCurrency);
  const lowestPriceCents =
    products.length >= 2 && sameCurrency ? Math.min(...products.map((p) => p.priceCents)) : null;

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

      {notice ? (
        <div
          className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
          role="status"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-xs font-medium underline">
            Dismiss
          </button>
        </div>
      ) : null}

  <Reveal>
      {/* Mobile (<md): stacked per-product cards. A min-w-[640px] scrolling table
          shows ~1.3 columns on a phone and the product header scrolls away while
          specs are read — the stacked-card pattern used by Amazon/Google-Shopping
          compare keeps every product's full picture on one screen. */}
      <div className="mt-6 space-y-4 md:hidden">
        {products.map((p) => (
          <MobileCompareCard
            key={p.id}
            product={p}
            specKeys={allSpecKeys}
            lowestPriceCents={lowestPriceCents}
            added={addedId === p.id}
            onQuickAdd={() => void quickAdd(p)}
            onRemove={() => remove(p.id)}
          />
        ))}
      </div>

      {/* Desktop (md+): side-by-side table. */}
      <div className="mt-6 hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white md:block">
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

/**
 * Mobile compare card: one product's full attribute set in a single scannable
 * block (thumb + title + price header, dl spec rows, CTA + remove footer).
 * Attribute values mirror the desktop table's cell logic exactly.
 */
function MobileCompareCard({
  product: p,
  specKeys,
  lowestPriceCents,
  added,
  onQuickAdd,
  onRemove,
}: {
  product: ProductDTO;
  specKeys: string[];
  lowestPriceCents: number | null;
  added: boolean;
  onQuickAdd: () => void;
  onRemove: () => void;
}) {
  const unavailable = isProductUnavailable(p);
  const lowest = lowestPriceCents !== null && p.priceCents === lowestPriceCents;

  const rows: { label: string; value: string }[] = [
    {
      label: 'Rating',
      value: `${p.ratingAvg.toFixed(1)} / 5 (${p.ratingCount} rating${p.ratingCount === 1 ? '' : 's'})`,
    },
    { label: 'Type', value: fulfillmentLabel(p.fulfillmentType) },
    { label: 'Availability', value: availabilityLabel(p) },
    {
      label: 'Wholesale',
      value:
        p.wholesaleTiers.length > 0
          ? `From ${formatCents(Math.min(...p.wholesaleTiers.map((t) => t.unitPriceCents)), p.storeCurrency ?? 'USD')}`
          : '—',
    },
    { label: 'Brand', value: p.brand || '—' },
    ...specKeys.map((k) => ({ label: k, value: String(p.specs?.[k] ?? '—') })),
  ];

  return (
    <article className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex gap-4 p-4">
        <Link href={`/product/${p.slug}`} className="shrink-0" tabIndex={-1} aria-hidden={true}>
          <div className="aspect-square w-20 overflow-hidden rounded-lg bg-zinc-100">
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
                  'flex h-full w-full items-center justify-center bg-gradient-to-br p-1 text-center text-[11px] font-bold text-white',
                  gradientFor(p.id),
                )}
              >
                {p.title}
              </div>
            )}
          </div>
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/product/${p.slug}`}>
            <span className="line-clamp-2 font-semibold text-zinc-900 hover:text-accent">
              {p.title}
            </span>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold text-zinc-900 tabular-nums">
              {formatCents(p.priceCents, p.storeCurrency ?? 'USD')}
            </span>
            {lowest && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                Lowest price
              </span>
            )}
          </div>
        </div>
      </div>

      <dl className="divide-y divide-zinc-100 border-t border-zinc-100 px-4 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="shrink-0 text-zinc-500">{row.label}</dt>
            <dd className="text-right font-medium text-zinc-800 tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center gap-3 border-t border-zinc-100 p-4">
        {p.variants?.length ? (
          <Link
            href={`/product/${p.slug}`}
            className="btn-motion flex-1 rounded-lg bg-ink px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-ink-strong"
          >
            Choose options
          </Link>
        ) : p.fulfillmentType === 'service' && !(p.serviceSlots && p.serviceSlots.length > 0) ? (
          <Link
            href={`/product/${p.slug}`}
            className="btn-motion flex-1 rounded-lg bg-ink px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-ink-strong"
          >
            Choose slot
          </Link>
        ) : (
          <button
            type="button"
            disabled={unavailable}
            onClick={onQuickAdd}
            className="btn-motion flex-1 rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-ink-strong disabled:opacity-50"
          >
            {added ? 'Added' : unavailable ? 'Out of stock' : 'Add to cart'}
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${p.title} from comparison`}
          className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm font-medium text-red-600 hover:bg-zinc-50"
        >
          Remove
        </button>
      </div>
    </article>
  );
}
