'use client';

/**
 * Customer account (PRD 3.1 Wishlist & Store Following + PRD 3.4
 * Notifications): wishlist, followed stores, and real-time notifications.
 * Endpoints verified live: GET /me/wishlist ({products[]}), GET /me/following,
 * GET /notifications, POST /notifications/:id/read.
 */

import { Badge, EmptyState, Skeleton } from '@/components/ui';
import { ProductCard } from '@/components/product-card';
import { StoreCard } from '@/components/store-card';
import { useAuth } from '@/lib/auth-context';
import { apiGet, apiPost } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

interface NotificationEntry {
  id: string;
  storeId: string | null;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

interface WishlistEntry {
  productId: string;
  product: ProductDTO;
}

export default function AccountPage() {
  const { user, profile } = useAuth();
  const [wishlist, setWishlist] = useState<ProductDTO[]>([]);
  const [following, setFollowing] = useState<StoreDTO[]>([]);
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [tab, setTab] = useState<'wishlist' | 'following' | 'notifications'>('wishlist');
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(() => {
    apiGet<NotificationEntry[]>('/notifications')
      .then(({ data }) => setNotifications(data))
      .catch(() => setNotifications([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    void apiGet<WishlistEntry[]>('/me/wishlist')
      .then(({ data }) => setWishlist(data.map((w) => w.product)))
      .catch(() => setWishlist([]));
    void apiGet<StoreDTO[]>('/me/following')
      .then(({ data }) => setFollowing(data))
      .catch(() => setFollowing([]));
    loadNotifications();
    setLoading(false);
  }, [user, loadNotifications]);

  // Light polling keeps notifications fresh (realtime upgrade noted in handoff).
  useEffect(() => {
    if (!user) return;
    const id = window.setInterval(loadNotifications, 30_000);
    return () => window.clearInterval(id);
  }, [user, loadNotifications]);

  async function markRead(id: string) {
    await apiPost(`/notifications/${id}/read`).catch(() => undefined);
    setNotifications((list) => list.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-14">
        <EmptyState
          title="Sign in to view your account"
          description="Your wishlist, followed stores, and notifications live here once you're signed in."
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

  const unread = notifications.filter((n) => !n.isRead).length;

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
            ['notifications', `Notifications${unread > 0 ? ` (${unread} new)` : ''}`],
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
        {!loading && tab === 'notifications' &&
          (notifications.length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description="Order updates, seller chat replies, and store announcements will appear here."
            />
          ) : (
            <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
              {notifications.map((n) => (
                <li key={n.id} className="flex items-start gap-3 px-5 py-4">
                  <Badge tone={n.isRead ? 'neutral' : 'indigo'}>{n.type.replace(/_/g, ' ')}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-zinc-900">{n.title}</p>
                    <p className="mt-0.5 text-sm text-zinc-600">{n.body}</p>
                    <p className="mt-1 text-xs text-zinc-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.isRead && (
                    <button
                      onClick={() => void markRead(n.id)}
                      className="shrink-0 text-xs font-medium text-indigo-600 hover:underline"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
