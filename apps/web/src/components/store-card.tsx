'use client';

import { Badge, Card, StarRating } from '@/components/ui';
import { cx, gradientFor, initialsFor } from '@/lib/utils';
import type { StoreDTO } from '@easyshop/shared';
import Link from 'next/link';

/** Store card for the Stores Directory and account "following" list. */
export function StoreCard({ store, className }: { store: StoreDTO; className?: string }) {
  return (
    <Card className={cx('card-lift overflow-hidden', className)}>
      <div className="relative h-24 bg-zinc-100">
        {store.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={store.coverUrl}
            alt={`${store.name} cover`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className={cx('h-full w-full bg-gradient-to-br', gradientFor(store.id))} />
        )}
        <div className="absolute -bottom-5 left-4 flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-white shadow">
          {store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.logoUrl}
              alt={`${store.name} logo`}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-sm font-bold text-white',
                gradientFor(store.name),
              )}
            >
              {initialsFor(store.name)}
            </div>
          )}
        </div>
        {store.isFeatured && (
          <Badge tone="amber" className="absolute top-2 right-2">
            Featured
          </Badge>
        )}
      </div>
      <div className="px-4 pt-7 pb-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/store/${store.slug}`}
            className="text-sm font-semibold text-zinc-900 hover:text-indigo-700"
          >
            {store.name}
          </Link>
          <StarRating rating={store.ratingAvg} />
        </div>
        <p className="mt-1 line-clamp-2 min-h-[2rem] text-xs text-zinc-500">{store.tagline}</p>
        <div className="mt-2 flex items-center gap-3 text-xs text-zinc-500">
          <span>{store.productCount} products</span>
          <span aria-hidden>·</span>
          <span>{store.followerCount} followers</span>
        </div>
        <div className="mt-3 flex gap-2">
          {/* Direct jump to the seller's custom-built storefront (PRD 3.1). */}
          <Link
            href={`/storefront/${store.slug}`}
            className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-center text-sm font-medium text-white hover:bg-indigo-700"
          >
            Visit Store
          </Link>
          <FollowButton storeId={store.id} />
        </div>
      </div>
    </Card>
  );
}

function FollowButton({ storeId }: { storeId: string }) {
  return (
    <button
      onClick={() =>
        window.dispatchEvent(new CustomEvent('esai:toggle-follow', { detail: { storeId } }))
      }
      className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
      title="Follow store"
    >
      Follow
    </button>
  );
}
