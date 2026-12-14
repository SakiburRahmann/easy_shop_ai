'use client';

/**
 * CatalogCard — the dense, price-first listing card for the /search catalog
 * grid (owner directive 2026-12-14 17:05Z: "we need entirely new polished UI,
 * like shopify and amazon"). This is a NEW composition, deliberately different
 * from ProductCard (which stays on the marketplace rails/stores):
 *
 * - Amazon listing-card pattern: no add-to-cart button on grid cards — the PDP
 *   owns the buy decision; the whole card navigates to the PDP.
 * - Price-first hierarchy: discount % (red) + list-price strike above the
 *   big price, Amazon ordering.
 * - Brand as an accent link that narrows the catalog by that brand.
 * - Square image on white (catalog grid standard), low-stock line.
 *
 * Tokens per DESIGN.md 2.1/2.3: ink stays on primary actions (none here —
 * card-level), accent for links/hover, zinc neutrals, rounded-lg card.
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
  const imgRef = useRef<HTMLImageElement>(null);

  // Reset image loading state when the card content changes (faceted paging).
  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
  }, [product.id]);

  const image = product.images?.[0];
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
        'card-lift group flex h-full flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white',
        className,
      )}
    >
      <Link
        href={`/product/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-white"
        aria-label={product.title}
        tabIndex={-1}
      >
        {image && !imgFailed ? (
          <>
            {!imgLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
            <img
              ref={imgRef}
              src={thumbnailUrl(image, 640)}
              alt=""
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => {
                setImgFailed(true);
                setImgLoaded(true);
              }}
              className={cx(
                'h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.03]',
                imgLoaded ? 'opacity-100' : 'opacity-0',
              )}
              decoding="async"
            />
          </>
        ) : (
          <div
            className={cx(
              'flex h-full w-full items-center justify-center text-white',
              surfaceToneFor(product.id),
            )}
          >
            <span className="px-4 text-center text-sm font-semibold leading-snug">{product.title}</span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-3.5">
        {product.brand ? (
          <Link
            href={brandHref}
            className="truncate text-[11px] font-semibold tracking-wide text-accent hover:text-accent-strong"
          >
            {product.brand}
          </Link>
        ) : null}
        <Link
          href={`/product/${product.slug}`}
          className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-zinc-900 hover:text-accent"
        >
          {product.title}
        </Link>
        <div className="mt-1.5 flex items-center gap-1.5">
          <StarRating rating={product.ratingAvg} />
          <span className="text-xs text-zinc-500 tabular-nums">({product.ratingCount})</span>
        </div>

        {/* Price-first block (Amazon ordering: discount + list price, then price) */}
        <div className="mt-2">
          {discountPct > 0 && listPrice ? (
            <p className="flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-red-600 tabular-nums">-{discountPct}%</span>
              <span className="text-xs text-zinc-500 line-through tabular-nums">{listPrice}</span>
            </p>
          ) : null}
          <p className="flex items-baseline gap-0.5 text-zinc-950 tabular-nums">
            <span className="text-xs font-medium">{price.symbol}</span>
            <span className="text-xl font-bold tracking-tight">{price.dollars}</span>
            <span className="text-xs font-medium">{price.cents}</span>
          </p>
        </div>

        {lowStock && (
          <p className="mt-1 text-xs font-medium text-red-600 tabular-nums">
            Only {product.stockQty} left
          </p>
        )}

        <p className="mt-auto truncate pt-2.5 text-xs text-zinc-500">
          Sold by{' '}
          <Link href={storeHref} className="font-medium text-accent hover:text-accent-strong">
            {product.storeName || 'marketplace seller'}
          </Link>
        </p>
      </div>
    </div>
  );
}
