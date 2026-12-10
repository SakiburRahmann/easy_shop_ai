'use client';

/**
 * Shared search-suggest popover panel used by BOTH header search fields
 * (desktop header bar and the mobile navigation drawer) so shoppers get the
 * same predictive-suggest experience on every viewport — the established
 * pattern (Shopify Dawn, Amazon, Etsy mobile search).
 *
 * The panel is presentational: all state (query, suggestions, loading,
 * activeIndex) lives in SiteHeader. Every instance owns a unique id scope so
 * the two instances never collide in the DOM (option ids, listbox id, group
 * labels, status region are all namespaced per instance).
 */
import { ArrowUpRight, Package, Store } from 'lucide-react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { formatMoney } from '@/features/commerce/format';
import { thumbnailUrl } from '@/lib/img-variants';
import { hasAnySuggestions, type SuggestResponse } from '@/lib/search-suggest';

export interface SearchSuggestPanelProps {
  /** Unique per-instance scope for option ids, e.g. the instance's useId(). */
  idScope: string;
  suggestions: SuggestResponse;
  loading: boolean;
  cleanQuery: string;
  /** sr-only live-region text (empty string = silent). */
  statusMessage: string;
  /** Fully-qualified option id of the active option, or null when none. */
  activeOptionId: string | null;
  onOptionNavigate: () => void;
}

export function buildOptionId(idScope: string, baseId: string): string {
  return `${idScope}-${baseId}`;
}

export function SearchSuggestPanel({
  idScope,
  suggestions,
  loading,
  cleanQuery,
  statusMessage,
  activeOptionId,
  onOptionNavigate,
}: SearchSuggestPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const hasSuggestions = hasAnySuggestions(suggestions);
  const listboxId = `${idScope}-listbox`;
  const productsLabelId = `${idScope}-products-label`;
  const storesLabelId = `${idScope}-stores-label`;

  return (
    <motion.div
      key="search-suggest-panel"
      initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="absolute right-0 left-0 top-full z-50 mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl"
    >
        <p aria-live="polite" role="status" className="sr-only">
          {statusMessage}
        </p>
        {loading && !hasSuggestions ? (
          <p className="px-4 py-3 text-xs text-zinc-500">Searching catalog…</p>
        ) : !hasSuggestions ? (
          <div className="px-4 py-3 text-xs text-zinc-500">
            No instant matches for &ldquo;{cleanQuery}&rdquo;. Press Enter to run full search.
          </div>
        ) : (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Search suggestions"
            className="max-h-96 divide-y divide-zinc-100 overflow-y-auto"
          >
            {suggestions.products.length > 0 && (
              <div role="group" aria-labelledby={productsLabelId} className="p-2">
                <p
                  id={productsLabelId}
                  className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
                >
                  Products
                </p>
                {suggestions.products.map((product) => {
                  const optionId = buildOptionId(idScope, `product:${product.id}`);
                  const isSelected = activeOptionId === optionId;
                  return (
                    <Link
                      key={product.id}
                      id={optionId}
                      role="option"
                      aria-selected={isSelected}
                      href={`/product/${encodeURIComponent(product.slug)}`}
                      onClick={onOptionNavigate}
                      className={`flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors ${
                        isSelected ? 'bg-accent-soft text-zinc-950' : 'hover:bg-zinc-50'
                      }`}
                    >
                      {product.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbnailUrl(product.image, 120)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded border border-zinc-200 object-cover"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-100 text-zinc-500">
                          <Package className="h-4 w-4" aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-900">
                          {product.title}
                        </p>
                        <p className="truncate text-xs text-zinc-500">
                          {product.storeName || product.brand || 'EasyShop catalog'}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-900">
                        {formatMoney(product.priceCents)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}

            {suggestions.stores.length > 0 && (
              <div role="group" aria-labelledby={storesLabelId} className="p-2">
                <p
                  id={storesLabelId}
                  className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
                >
                  Stores
                </p>
                {suggestions.stores.map((store) => {
                  const optionId = buildOptionId(idScope, `store:${store.id}`);
                  const isSelected = activeOptionId === optionId;
                  return (
                    <Link
                      key={store.id}
                      id={optionId}
                      role="option"
                      aria-selected={isSelected}
                      href={`/store/${encodeURIComponent(store.slug)}`}
                      onClick={onOptionNavigate}
                      className={`flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors ${
                        isSelected ? 'bg-accent-soft text-zinc-950' : 'hover:bg-zinc-50'
                      }`}
                    >
                      {store.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbnailUrl(store.logoUrl, 96)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 shrink-0 rounded border border-zinc-200 object-cover"
                        />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-100 text-zinc-500">
                          <Store className="h-4 w-4" aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-900">
                          {store.name}
                        </p>
                        {store.tagline ? (
                          <p className="truncate text-xs text-zinc-500">{store.tagline}</p>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                        {store.productCount} items
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <Link
          href={`/search?q=${encodeURIComponent(cleanQuery)}`}
          onClick={onOptionNavigate}
          className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50 px-4 py-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-strong"
        >
          <span>View all results for &ldquo;{cleanQuery}&rdquo;</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </motion.div>
  );
}
