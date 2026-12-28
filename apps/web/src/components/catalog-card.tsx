'use client';

/**
 * CatalogCard — price-first listing card for the /search catalog grid.
 * Brand, title, rating, discount + list price, large price, low-stock line,
 * seller. The product page owns the buy decision.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { StarRating } from '@/components/ui';
import { thumbnailUrl } from '@/lib/img-variants';
import { cx, surfaceToneFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';

interface PriceParts {
  symbol: string;
  dollars: string;
  cents: string;
}

function priceParts(cents: number, currency = 'USD'): PriceParts {
  const safeCurrency = currency && currency.trim().length === 3 ? currency.trim().toUpperCase() : 'USD';
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCurrency,
    }).formatToParts(safe / 100);
    const symbol = parts.find((p) => p.type === 'currency')?.value ?? '$';
    const dollars =
      parts
        .filter((p) => p.type === 'integer' || p.type === 'group')
        .map((p) => p.value)
        .join('') || '0';
    const centsStr = parts.find((p) => p.type === 'fraction')?.value ?? '00';
    return { symbol, dollars, cents: centsStr };
  } catch {
    return { symbol: '$', dollars: String(Math.floor(safe / 100)), cents: String(safe % 100).padStart(2, '0') };
  }
}

export function CatalogCard({ product, className }: { product: ProductDTO; className?: string }) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setSecondaryFailed(false);
  }, [product.id]);

  const image = product.images?.[0];
  const secondaryImage =
    product.images?.[1] && product.images[1] !== image ? product.images[1] : null;
  const compareAt = product.compareAtPriceCents ?? 0;
  const discountPct =
    compareAt > product.priceCents
      ? Math.round(((compareAt - product.priceCents) / compareAt) * 100)
      : 0;
  const lowStock = product.trackInventory && product.stockQty > 0 && product.stockQty <= 5;
  const price = priceParts(product.priceCents, product.storeCurrency);
  const listPrice =
    compareAt > product.priceCents
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: product.storeCurrency ?? 'USD' }).format(compareAt / 100)
      : null;
  const brandHref = `/search?brand=${encodeURIComponent(product.brand)}`;
  const storeHref = product.storeSlug ? `/store/${product.storeSlug}` : '/stores';

  return (
    <div
      className={cx(
        'card-lift group flex h-full flex-col overflow-hidden rounded-[26px] border border-line bg-paper p-2',
        className,
      )}
    >
      <Link
        href={`/product/${product.slug}`}
        className="relative block aspect-square overflow-hidden rounded-[20px] bg-mist"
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
              width={640}
              height={640}
              referrerPolicy="no-referrer"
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
            <span className="px-4 text-center font-display text-lg font-medium leading-snug">
              {product.title}
            </span>
          </div>
        )}
        {discountPct > 0 && listPrice ? (
          <span className="absolute top-3 left-3 rounded-full bg-ember px-2.5 py-1 text-[11px] font-bold text-white tabular-nums">
            −{discountPct}%
          </span>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col px-2.5 pt-3.5 pb-3">
        {product.brand ? (
          <Link
            href={brandHref}
            className="truncate text-xs font-medium text-muted transition-colors hover:text-ember"
          >
            {product.brand}
          </Link>
        ) : null}
        <Link
          href={`/product/${product.slug}`}
          className="mt-1 line-clamp-2 text-[15px] leading-snug font-medium text-ink transition-colors hover:text-ember"
        >
          {product.title}
        </Link>

        {product.ratingCount > 0 && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <StarRating rating={product.ratingAvg} />
            <span className="text-[11px] text-muted tabular-nums">({product.ratingCount})</span>
          </div>
        )}

        <div className="mt-2.5">
          {discountPct > 0 && listPrice ? (
            <p className="flex items-baseline gap-1.5">
              <span className="text-xs text-muted line-through tabular-nums">{listPrice}</span>
            </p>
          ) : null}
          <p className="mt-0.5 flex items-baseline gap-0.5 text-ink tabular-nums">
            <span className="text-[13px] font-medium">{price.symbol}</span>
            <span className="text-[23px] font-semibold tracking-[-0.02em]">{price.dollars}</span>
            <span className="text-[13px] font-medium">{price.cents}</span>
          </p>
        </div>

        {lowStock && (
          <p className="mt-1 text-xs font-medium text-ember tabular-nums">
            Only {product.stockQty} left
          </p>
        )}

        <p className="mt-auto truncate pt-3 text-xs text-muted">
          Sold by{' '}
          <Link href={storeHref} className="font-medium text-ink transition-colors hover:text-ember">
            {product.storeName || 'marketplace seller'}
          </Link>
        </p>
      </div>
    </div>
  );
}
