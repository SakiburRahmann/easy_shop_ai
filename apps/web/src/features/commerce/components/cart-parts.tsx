'use client';

import Link from 'next/link';
import type { CartItemDTO } from '@easyshop/shared';
import { Truck, X } from 'lucide-react';
import { freeShippingProgress } from '../cart-presentation';
import { formatMoney } from '../format';
import { FulfilmentBadge, ServiceSlotLine } from './order-parts';
import { QuantityStepper } from './primitives';

export function ProductThumb({ images, title, className = 'h-20 w-20' }: { images: string[]; title: string; className?: string }) {
  const src = images[0];
  if (!src) {
    return (
      <div className={`grid shrink-0 place-items-center rounded-lg border border-zinc-200 bg-zinc-50 font-display text-xl text-zinc-400 ${className}`} aria-hidden>
        {title.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={title}
      className={`shrink-0 rounded-lg border border-zinc-200 object-cover ${className}`}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

/**
 * Desktop column anatomy for cart lines (Amazon cart pattern): the store
 * group's header row and every line row MUST use the same template so the
 * Price / Quantity / Subtotal columns stay aligned. Mobile collapses to the
 * stacked card layout (the lg: branches below are display-only).
 */
export const CART_LINE_GRID = 'lg:grid-cols-[minmax(0,1fr)_7.5rem_10rem_7.5rem]';
export const CART_LINE_GAP = 'lg:gap-x-6';

export function CartLineRow({ item, currency, busy = false, onQuantityChange, onRemove, footer }: { item: CartItemDTO; currency?: string | null; busy?: boolean; onQuantityChange?: (quantity: number) => void; onRemove?: () => void; footer?: React.ReactNode }) {
  const maxQuantity = item.product.trackInventory && item.product.stockQty > 0 ? Math.min(999, item.product.stockQty) : 999;
  const outOfStock = item.product.trackInventory && item.product.stockQty <= 0;
  // A line whose product or store is no longer active (draft/suspended):
  // quantity changes are pointless because checkout refuses the line anyway.
  const unavailable = item.unavailable === 'inactive_product' || item.unavailable === 'inactive_store';
  const unavailableLabel =
    item.unavailable === 'inactive_store' ? 'Store currently unavailable' : 'Currently unavailable';

  const qtyControl = onQuantityChange && !unavailable ? (
    <QuantityStepper value={item.quantity} onChange={onQuantityChange} max={maxQuantity} disabled={busy} />
  ) : (
    <p className="text-sm text-zinc-600">Qty {item.quantity}</p>
  );
  const removeControl = onRemove ? (
    <button
      type="button"
      onClick={onRemove}
      disabled={busy}
      className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex items-center gap-1 rounded text-xs text-zinc-500 hover:text-red-600 disabled:opacity-50"
    >
      <X className="h-3.5 w-3.5" aria-hidden />
      Remove
    </button>
  ) : null;

  return (
    <li className={`py-5 ${unavailable ? 'opacity-75' : ''}`}>
      <div className={`flex gap-4 lg:grid ${CART_LINE_GRID} ${CART_LINE_GAP} lg:items-start`}>
        {/* Column 1 (all breakpoints): thumb + item info. */}
        <div className="flex min-w-0 gap-4">
          <ProductThumb images={item.product.images} title={item.product.title} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <LinkFallback slug={item.product.slug} title={item.product.title} />
                {item.variant ? <p className="mt-0.5 text-xs text-zinc-500">{item.variant.title}</p> : null}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <FulfilmentBadge type={item.fulfillmentType} />
                  {unavailable ? (
                    <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700">
                      {unavailableLabel}
                    </span>
                  ) : null}
                  {outOfStock && !unavailable ? <span className="text-xs font-medium text-red-600">Out of stock</span> : null}
                </div>
                <ServiceSlotLine slot={item.serviceSlot} />
              </div>
              {/* Mobile-only line price (desktop gets the aligned columns). */}
              <div className="text-right lg:hidden">
                <p className="text-sm font-semibold text-zinc-900 tabular-nums">{formatMoney(item.lineTotalCents, currency)}</p>
                {/* The unit price only adds information when the quantity is more than one. */}
                {item.quantity > 1 ? (
                  <p className="text-xs text-zinc-500 tabular-nums">{formatMoney(item.unitPriceCents, currency)} each</p>
                ) : null}
              </div>
            </div>
            {/* Mobile qty + remove row. */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 lg:hidden">
              {qtyControl}
              {removeControl}
            </div>
            {footer}
          </div>
        </div>

        {/* Column 2 (desktop): unit price — the per-item figure, Amazon's "Price". */}
        <div className="hidden text-right lg:block">
          <p className="text-sm text-zinc-500 tabular-nums">{formatMoney(item.unitPriceCents, currency)}</p>
        </div>

        {/* Column 3 (desktop): quantity stepper + Delete, Amazon row order. */}
        <div className="hidden lg:block">
          {qtyControl}
          {removeControl ? <div className="mt-1.5">{removeControl}</div> : null}
        </div>

        {/* Column 4 (desktop): line subtotal, the only bold money on the row. */}
        <div className="hidden text-right lg:block">
          <p className="text-sm font-semibold text-zinc-900 tabular-nums">{formatMoney(item.lineTotalCents, currency)}</p>
          {outOfStock && !unavailable ? <p className="mt-0.5 text-xs font-medium text-red-600">Out of stock</p> : null}
        </div>
      </div>
    </li>
  );
}

function LinkFallback({ slug, title }: { slug: string; title: string }) {
  if (!slug) return <p className="font-medium text-zinc-900">{title}</p>;
  return (
    <Link href={`/product/${slug}`} className="link-underline font-medium text-zinc-900">
      {title}
    </Link>
  );
}

/**
 * How far the store group is from free shipping, as a meter plus one sentence
 * (the Shopify-Dawn free-shipping bar). `subtotalCents` is the subtotal after
 * promo codes, which is the figure the server prices shipping against.
 */
export function FreeShippingMeter({ subtotalCents, thresholdCents, currency }: { subtotalCents: number; thresholdCents: number | null; currency?: string | null }) {
  if (thresholdCents === null || thresholdCents <= 0) return null;
  const progress = freeShippingProgress(subtotalCents, thresholdCents);
  const label = progress.unlocked
    ? 'You unlocked free shipping from this store.'
    : `Add ${formatMoney(progress.remainingCents, currency)} more for free shipping from this store.`;
  return (
    <div className="w-full sm:w-80">
      <p
        className={`flex items-center gap-1.5 text-xs font-medium tabular-nums ${
          progress.unlocked ? 'text-emerald-700' : 'text-zinc-600'
        }`}
      >
        <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {label}
      </p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100"
        role="progressbar"
        aria-label="Progress towards free shipping from this store"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${
            progress.unlocked ? 'bg-emerald-500' : 'bg-accent'
          }`}
          style={{ width: `${progress.percent}%` }}
        />
      </div>
    </div>
  );
}
