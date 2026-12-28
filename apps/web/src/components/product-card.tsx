'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Check, ShoppingBag } from 'lucide-react';
import { Card, StarRating } from '@/components/ui';
import { isProductUnavailable } from '@/features/commerce/catalog-availability';
import { useCart } from '@/lib/cart-context';
import { readCompareIds, writeCompareIds } from '@/lib/compare-storage';
import { getSingleCardBadge } from '@/lib/discovery-helpers';
import { thumbnailUrl } from '@/lib/img-variants';
import { pickFirstAvailableServiceSlot } from '@/lib/marketplace-helpers';
import { cx, formatCents, surfaceToneFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';

export function ProductCard({ product, className }: { product: ProductDTO; className?: string }) {
  const { addItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [inCompare, setInCompare] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const sync = () => setInCompare(readCompareIds().includes(product.id));
    sync();
    window.addEventListener('esai:compare-changed', sync);
    return () => window.removeEventListener('esai:compare-changed', sync);
  }, [product.id]);

  const image = product.images[0];
  const secondaryImage = product.images[1] && product.images[1] !== image ? product.images[1] : null;

  useEffect(() => {
    setImgFailed(false);
    setSecondaryFailed(false);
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
  const discountPct = onSale
    ? Math.round(((product.compareAtPriceCents! - product.priceCents) / product.compareAtPriceCents!) * 100)
    : 0;
  const topBadge = getSingleCardBadge(product);
  const unavailable = isProductUnavailable(product);
  const availableServiceSlot =
    product.fulfillmentType === 'service'
      ? pickFirstAvailableServiceSlot(product.serviceSlots)
      : null;
  const needsSlotOnPdp = product.fulfillmentType === 'service' && !availableServiceSlot;
  const bulkFrom =
    product.wholesaleTiers.length > 0
      ? Math.min(...product.wholesaleTiers.map((t) => t.unitPriceCents))
      : null;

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
    writeCompareIds(
      ids.includes(product.id) ? ids.filter((id) => id !== product.id) : [...ids, product.id],
    );
  }

  return (
    <Card
      className={cx(
        'card-lift group relative flex h-full flex-col overflow-hidden rounded-[26px] p-2',
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-[20px] bg-mist">
        <Link
          href={`/product/${product.slug}`}
          className="relative block aspect-square overflow-hidden"
          aria-label={product.title}
          tabIndex={-1}
        >
          {image && !imgFailed ? (
            <>
              {!imgLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
              <img
                ref={imgRef}
                src={thumbnailUrl(image, 640)}
                alt={product.title}
                referrerPolicy="no-referrer"
                width={640}
                height={640}
                loading="lazy"
                onLoad={() => setImgLoaded(true)}
                onError={() => {
                  setImgFailed(true);
                  setImgLoaded(true);
                }}
                className={cx(
                  'h-full w-full object-cover transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]',
                  imgLoaded ? 'opacity-100' : 'opacity-0',
                )}
                decoding="async"
              />
              {secondaryImage && !secondaryFailed && (
                <img
                  src={thumbnailUrl(secondaryImage, 640)}
                  alt=""
                  aria-hidden
                  referrerPolicy="no-referrer"
                  width={640}
                  height={640}
                  loading="lazy"
                  onError={() => setSecondaryFailed(true)}
                  className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                  decoding="async"
                />
              )}
            </>
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center text-paper',
                surfaceToneFor(product.id),
              )}
            >
              <span className="px-5 text-center font-display text-xl leading-snug font-medium">
                {product.title}
              </span>
            </div>
          )}
        </Link>

        {onSale && discountPct > 0 ? (
          <span className="absolute top-3 left-3 rounded-full bg-ember px-2.5 py-1 text-[11px] font-bold text-white tabular-nums">
            −{discountPct}%
          </span>
        ) : topBadge ? (
          <span className="absolute top-3 left-3 rounded-full bg-paper px-2.5 py-1 text-[11px] font-semibold text-ink shadow-sm">
            {topBadge.label}
          </span>
        ) : null}

        <button
          type="button"
          onClick={toggleCompare}
          aria-label={inCompare ? `Remove ${product.title} from compare` : `Add ${product.title} to compare`}
          aria-pressed={inCompare}
          title={inCompare ? 'In compare list' : 'Compare'}
          className={cx(
            'press absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-300 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100',
            inCompare
              ? 'border-ink bg-ink text-paper'
              : 'border-transparent bg-paper/95 text-ink hover:bg-ink hover:text-paper',
          )}
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
        </button>

        {!unavailable && !needsSlotOnPdp && (
          <div className="absolute inset-x-3 bottom-3 z-10 translate-y-2 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 max-md:translate-y-0 max-md:opacity-100">
            <button
              type="button"
              disabled={busy}
              onClick={(e) => void handleAdd(e)}
              className={cx(
                'btn-motion flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold shadow-lift disabled:opacity-60',
                added ? 'bg-ember text-white' : 'bg-paper text-ink hover:bg-ink hover:text-paper',
              )}
            >
              {added ? (
                <Check className="h-4 w-4 pop-in" aria-hidden />
              ) : (
                <ShoppingBag className="h-4 w-4" aria-hidden />
              )}
              <span className="sr-only">{product.title}: </span>
              {busy
                ? 'Adding…'
                : added
                  ? 'Added'
                  : product.fulfillmentType === 'service'
                    ? 'Book first slot'
                    : 'Add to cart'}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col px-2.5 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          {product.storeName ? (
            <Link
              href={product.storeSlug ? `/store/${product.storeSlug}` : '/stores'}
              className="min-w-0 truncate text-xs font-medium text-muted transition-colors hover:text-ember"
            >
              {product.storeName}
            </Link>
          ) : (
            <span />
          )}
          {product.ratingCount > 0 && (
            <span className="flex shrink-0 items-center gap-1">
              <StarRating rating={product.ratingAvg} />
              <span className="text-[11px] text-muted tabular-nums">({product.ratingCount})</span>
            </span>
          )}
        </div>

        <Link
          href={`/product/${product.slug}`}
          className="mt-1 line-clamp-2 text-[15px] leading-snug font-medium text-ink transition-colors hover:text-ember"
        >
          {product.title}
        </Link>

        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[20px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
            {formatCents(product.priceCents, currency)}
          </span>
          {onSale && (
            <span className="text-[13px] text-muted line-through tabular-nums">
              {formatCents(product.compareAtPriceCents ?? 0, currency)}
            </span>
          )}
        </div>

        {bulkFrom !== null && (
          <p className="mt-1 text-xs text-muted tabular-nums">
            Bulk from {formatCents(bulkFrom, currency)}
          </p>
        )}

        {addError && (
          <p className="mt-2 text-xs font-medium text-ember" role="alert">
            {addError}
          </p>
        )}

        {(unavailable || needsSlotOnPdp) && (
          <div className="mt-auto pt-3">
            {unavailable ? (
              <p className="flex h-10 items-center justify-center rounded-full bg-mist text-xs font-semibold text-muted">
                Out of stock
              </p>
            ) : (
              <Link
                href={`/product/${product.slug}`}
                className="btn-motion flex h-10 items-center justify-center rounded-full border border-line-strong px-4 text-[13px] font-semibold text-ink hover:border-ink hover:bg-ink hover:text-paper"
              >
                Choose a time
              </Link>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
