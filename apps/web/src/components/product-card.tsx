'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, CalendarClock, Check, ShoppingBag } from 'lucide-react';
import { Badge, Card, StarRating } from '@/components/ui';
import { isProductUnavailable } from '@/features/commerce/catalog-availability';
import { useCart } from '@/lib/cart-context';
import { getSingleCardBadge } from '@/lib/discovery-helpers';
import { thumbnailUrl } from '@/lib/img-variants';
import { pickFirstAvailableServiceSlot } from '@/lib/marketplace-helpers';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';

const COMPARE_KEY = 'esai_compare_v1';

function readCompareIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COMPARE_KEY) ?? '[]') as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ProductCard({ product, className }: { product: ProductDTO; className?: string }) {
  const { addItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [inCompare, setInCompare] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const sync = () => setInCompare(readCompareIds().includes(product.id));
    sync();
    window.addEventListener('esai:compare-changed', sync);
    return () => window.removeEventListener('esai:compare-changed', sync);
  }, [product.id]);

  const image = product.images[0];

  useEffect(() => {
    setImgFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [image]);

  const currency = product.storeCurrency || 'USD';
  const onSale =
    product.compareAtPriceCents !== null && product.compareAtPriceCents > product.priceCents;
  const topBadge = getSingleCardBadge(product);
  const unavailable = isProductUnavailable(product);
  const availableServiceSlot =
    product.fulfillmentType === 'service'
      ? pickFirstAvailableServiceSlot(product.serviceSlots)
      : null;
  const needsSlotOnPdp = product.fulfillmentType === 'service' && !availableServiceSlot;

  async function handleAdd(e: React.MouseEvent) {
    e.preventDefault();
    if (busy || unavailable || needsSlotOnPdp) return;
    setBusy(true);
    setAddError(null);
    try {
      await addItem({
        productId: product.id,
        quantity: 1,
        serviceSlot: availableServiceSlot,
      });
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add item.');
    } finally {
      setBusy(false);
    }
  }

  function toggleCompare(e: React.MouseEvent) {
    e.preventDefault();
    const ids = readCompareIds();
    const next = ids.includes(product.id)
      ? ids.filter((id) => id !== product.id)
      : [...ids, product.id].slice(-4);
    window.localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('esai:compare-changed'));
  }

  const metaParts: string[] = [];
  if (product.storeName) metaParts.push(product.storeName);
  if (product.fulfillmentType !== 'physical') metaParts.push(fulfillmentLabel(product.fulfillmentType));

  return (
    <Card className={cx('card-lift group flex h-full flex-col overflow-hidden', className)}>
      <Link href={`/product/${product.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
          {image && !imgFailed ? (
            <>
              {!imgLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={thumbnailUrl(image, 640)}
                alt={product.title}
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded(true)}
                onError={() => {
                  setImgFailed(true);
                  setImgLoaded(true);
                }}
                className={cx(
                  'h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.04]',
                  imgLoaded ? 'opacity-100' : 'opacity-0',
                )}
                decoding="async"
              />
            </>
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-white',
                gradientFor(product.id),
              )}
            >
              <span className="px-4 text-center text-base font-semibold leading-snug">
                {product.title}
              </span>
            </div>
          )}

          {topBadge && (
            <div className="absolute top-2.5 left-2.5">
              <Badge
                tone={topBadge.tone}
                className="bg-white/95 shadow-xs backdrop-blur-[2px] tabular-nums"
              >
                {topBadge.label}
              </Badge>
            </div>
          )}

          <button
            type="button"
            onClick={toggleCompare}
            aria-label={inCompare ? `Remove ${product.title} from compare` : `Add ${product.title} to compare`}
            aria-pressed={inCompare}
            title={inCompare ? 'In compare list' : 'Compare product'}
            className={cx(
              'press absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg border shadow-xs transition-all',
              inCompare
                ? 'border-ink bg-ink text-white'
                : 'border-zinc-200/90 bg-white/95 text-zinc-600 hover:bg-white hover:text-zinc-950',
            )}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          </button>

          <span
            aria-hidden
            className="pointer-events-none absolute right-2.5 bottom-2.5 translate-y-1 rounded-md bg-ink/85 px-2 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-xs transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100"
          >
            View details
          </span>
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        {metaParts.length > 0 && (
          <p className="truncate text-[11px] font-medium tracking-wide text-zinc-500">
            {metaParts.join(' · ')}
          </p>
        )}

        <Link
          href={`/product/${product.slug}`}
          className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-zinc-900 transition-colors hover:text-accent"
        >
          {product.title}
        </Link>

        <div className="mt-1.5 flex items-center gap-1.5">
          <StarRating rating={product.ratingAvg} />
          <span className="text-xs text-zinc-500 tabular-nums">({product.ratingCount})</span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-lg font-bold tracking-tight text-zinc-950 tabular-nums">
            {formatCents(product.priceCents, currency)}
          </span>
          {onSale && (
            <span className="text-sm text-zinc-500 line-through tabular-nums">
              {formatCents(product.compareAtPriceCents ?? 0, currency)}
            </span>
          )}
        </div>

        {product.wholesaleTiers.length > 0 && (
          <p className="mt-1 text-xs font-medium text-emerald-700 tabular-nums">
            Bulk from{' '}
            {formatCents(Math.min(...product.wholesaleTiers.map((t) => t.unitPriceCents)), currency)}
          </p>
        )}

        {addError && (
          <p className="mt-2 text-xs font-medium text-red-600" role="alert">
            {addError}
          </p>
        )}

        <div className="mt-auto pt-3">
          {unavailable ? (
            <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-center text-xs font-medium text-zinc-500">
              Out of stock
            </p>
          ) : needsSlotOnPdp ? (
            <Link
              href={`/product/${product.slug}`}
              className="btn-motion flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:border-ink hover:text-ink"
            >
              <CalendarClock className="h-4 w-4" aria-hidden />
              Choose time
            </Link>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => void handleAdd(e)}
              className={cx(
                'btn-motion press flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white disabled:opacity-60',
                added
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-ink hover:bg-ink-strong active:bg-ink',
              )}
            >
              {added ? <Check className="h-4 w-4" aria-hidden /> : <ShoppingBag className="h-4 w-4" aria-hidden />}
              <span className="sr-only">{product.title} — </span>
              {busy ? 'Adding…' : added ? 'Added' : product.fulfillmentType === 'service' ? 'Book first slot' : 'Add to cart'}
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
