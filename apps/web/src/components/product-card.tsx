'use client';

import { Badge, Card, StarRating } from '@/components/ui';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';
import Link from 'next/link';

/**
 * Product card used across marketplace rails, search results and store pages.
 * Money is cents per shared contract. Add-to-cart dispatches an event handled
 * by the cart bridge so this card stays server-renderable.
 */
export function ProductCard({ product, className }: { product: ProductDTO; className?: string }) {
  const image = product.images[0];
  const onSale =
    product.compareAtPriceCents !== null && product.compareAtPriceCents > product.priceCents;
  return (
    <Card className={cx('card-lift group overflow-hidden', className)}>
      <Link href={`/product/${product.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
          {image ? (
            // Seller uploads (Supabase Storage) and curated Unsplash URLs.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image}
              alt={product.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-white',
                gradientFor(product.id),
              )}
            >
              <span className="px-4 text-center text-lg font-semibold">{product.title}</span>
            </div>
          )}
          <div className="absolute top-2 left-2 flex gap-1.5">
            {product.fulfillmentType !== 'physical' && (
              <Badge tone="indigo" className="bg-white/90">
                {fulfillmentLabel(product.fulfillmentType)}
              </Badge>
            )}
            {onSale && (
              <Badge tone="red" className="bg-white/90">
                Sale
              </Badge>
            )}
          </div>
        </div>
      </Link>
      <div className="p-4">
        <Link
          href={`/product/${product.slug}`}
          className="line-clamp-2 text-sm font-semibold text-zinc-900 hover:text-indigo-700"
        >
          {product.title}
        </Link>
        <div className="mt-1.5 flex items-center gap-1.5">
          <StarRating rating={product.ratingAvg} />
          <span className="text-xs text-zinc-500">({product.ratingCount})</span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-lg font-bold text-zinc-900">
            {formatCents(product.priceCents)}
          </span>
          {onSale && (
            <span className="text-sm text-zinc-400 line-through">
              {formatCents(product.compareAtPriceCents ?? 0)}
            </span>
          )}
        </div>
        {product.wholesaleTiers.length > 0 && (
          <p className="mt-1 text-xs text-emerald-700">
            Bulk from{' '}
            {formatCents(Math.min(...product.wholesaleTiers.map((t) => t.unitPriceCents)))}
          </p>
        )}
        {product.stockQty === 0 ? (
          <p className="mt-2 text-xs font-medium text-red-600">Out of stock</p>
        ) : (
          <button
            onClick={(e) => {
              e.preventDefault();
              window.dispatchEvent(
                new CustomEvent('esai:add-to-cart', { detail: { productId: product.id, product } }),
              );
            }}
            className="mt-3 w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 active:bg-indigo-800"
          >
            Add to cart
          </button>
        )}
      </div>
    </Card>
  );
}
