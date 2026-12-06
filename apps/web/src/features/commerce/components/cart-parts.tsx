'use client';

import Link from 'next/link';
import type { CartItemDTO } from '@easyshop/shared';
import { X } from 'lucide-react';
import { formatMoney } from '../format';
import { formatServiceSlot, type ServiceSlotLike } from '../checkout-rules';
import { FulfilmentBadge, ServiceSlotLine } from './order-parts';
import { QuantityStepper } from './primitives';

export function ProductThumb({ images, title, className = 'h-20 w-20' }: { images: string[]; title: string; className?: string }) {
  const src = images[0];
  if (!src) {
    return (
      <div className={`grid shrink-0 place-items-center rounded-xl bg-stone-100 font-serif text-xl text-stone-400 ${className}`} aria-hidden>
        {title.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={title}
      className={`shrink-0 rounded-xl border border-stone-200 object-cover ${className}`}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

export function CartLineRow({ item, currency, busy = false, onQuantityChange, onRemove, footer }: { item: CartItemDTO; currency?: string | null; busy?: boolean; onQuantityChange?: (quantity: number) => void; onRemove?: () => void; footer?: React.ReactNode }) {
  const maxQuantity = item.product.trackInventory && item.product.stockQty > 0 ? Math.min(999, item.product.stockQty) : 999;
  const outOfStock = item.product.trackInventory && item.product.stockQty <= 0;
  return (
    <li className="flex gap-4 py-5">
      <ProductThumb images={item.product.images} title={item.product.title} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <LinkFallback slug={item.product.slug} title={item.product.title} />
            {item.variant ? <p className="mt-0.5 text-xs text-stone-500">{item.variant.title}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <FulfilmentBadge type={item.fulfillmentType} />
              {outOfStock ? <span className="text-xs font-medium text-red-600">Out of stock</span> : null}
            </div>
            <ServiceSlotLine slot={item.serviceSlot} />
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-stone-950 tabular-nums">{formatMoney(item.lineTotalCents, currency)}</p>
            <p className="text-xs text-stone-500 tabular-nums">{formatMoney(item.unitPriceCents, currency)} each</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {onQuantityChange ? (
            <QuantityStepper value={item.quantity} onChange={onQuantityChange} max={maxQuantity} disabled={busy} />
          ) : (
            <p className="text-sm text-stone-600">Qty {item.quantity}</p>
          )}
          {onRemove ? (
            <button type="button" onClick={onRemove} disabled={busy} className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-red-600 disabled:opacity-50">
              <X className="h-3.5 w-3.5" />
              Remove
            </button>
          ) : null}
        </div>
        {footer}
      </div>
    </li>
  );
}

function LinkFallback({ slug, title }: { slug: string; title: string }) {
  if (!slug) return <p className="font-medium text-stone-950">{title}</p>;
  return (
    <Link href={`/product/${slug}`} className="font-medium text-stone-950 hover:underline">
      {title}
    </Link>
  );
}

/** How far the store group is from free shipping, from the server's profile. */
export function FreeShippingNote({ subtotalCents, thresholdCents, currency }: { subtotalCents: number; thresholdCents: number | null; currency?: string | null }) {
  if (thresholdCents === null) return null;
  if (subtotalCents >= thresholdCents) {
    return <p className="text-xs font-medium text-emerald-700">You unlocked free shipping from this store.</p>;
  }
  return (
    <p className="text-xs text-stone-500">
      Add {formatMoney(thresholdCents - subtotalCents, currency)} more for free shipping from this store.
    </p>
  );
}

export function slotText(slot: Record<string, unknown> | null): string {
  return formatServiceSlot(slot as ServiceSlotLike | null);
}
