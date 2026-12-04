'use client';

/**
 * Customer account: profile, wishlist, followed stores (PRD 3.1 Wishlist &
 * Store Following). Endpoints: GET /me/wishlist, GET /me/following.
 */

import { EmptyState, Skeleton } from '@/components/ui';
import { ProductCard } from '@/components/product-card';
import { StoreCard } from '@/components/store-card';
import { useAuth } from '@/lib/auth-context';
import { apiGet } from '@/lib/api-client';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';

interface WishlistEntry {
  productId: string;
  product: ProductDTO;
}

export default function AccountPage() {
  const { user, profile } = useAuth();
  const [wishlist, setWishlist] = useState<ProductDTO[]>([]);
  const [following, setFollowing] = useState<StoreDTO[]>([]);
  const [tab, setTab] = useState<'wishlist' | 'following'>('wishlist');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    void apiGet<WishlistEntry[]>('/me/wishlist')
      .then(({ data }) => setWishlist(data.map((w) => w.product)))
      .catch(() => setWishlist([]));
    void apiGet<StoreDTO[]>('/me/following')
      .then(({ data }) => setFollowing(data))
      .catch(() => setFollowing([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-14">
        <EmptyState
          title="Sign in to view your account"
          description="Your wishlist, followed stores, and addresses live here once you're signed in."
          action={
            <Link
              href="/login?next=/account"
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="py-6">
      <h1 className="text-2xl font-bold text-zinc-900">
        Hi{profile?.fullName ? `, ${profile.fullName.split(' ')[0]}` : ''} 👋
      </h1>
      <p className="mt-1 text-sm text-zinc-500">{profile?.email}</p>

      <div className="mt-6 flex gap-2" role="tablist">
        {(
          [
            ['wishlist', `Wishlist (${wishlist.length})`],
            ['following', `Following (${following.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={
              tab === key
                ? 'rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white'
                : 'rounded-full border border-zinc-300 bg-white px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50'
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {loading && <Skeleton className="h-48 w-full" />}
        {!loading && tab === 'wishlist' &&
          (wishlist.length === 0 ? (
            <EmptyState
              title="Your wishlist is empty"
              description="Tap ♡ Save for later on any product to keep it here."
              action={
                <Link
                  href="/search"
                  className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Discover products
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {wishlist.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ))}
        {!loading && tab === 'following' &&
          (following.length === 0 ? (
            <EmptyState
              title="You're not following any stores"
              description="Follow stores from the directory to see their new arrivals first."
              action={
                <Link
                  href="/stores"
                  className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Browse stores
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {following.map((s) => (
                <StoreCard key={s.id} store={s} />
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
