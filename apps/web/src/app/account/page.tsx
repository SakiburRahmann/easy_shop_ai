'use client';

/**
 * Account hub: profile summary + navigation into the commerce feature pages
 * (Lane 3b): wishlist, orders, saved addresses, following, notifications.
 * Deep pages live at /wishlist, /orders, /account/addresses, /account/following,
 * /account/notifications — this page is the single entry point at /account.
 */

import { Badge, Card, EmptyState, Skeleton } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const LINKS = [
  {
    href: '/orders',
    title: 'Orders',
    body: 'Track deliveries, download digital purchases, cancel or request returns.',
  },
  {
    href: '/wishlist',
    title: 'Wishlist',
    body: 'Products you saved for later, synced across devices.',
  },
  {
    href: '/account/following',
    title: 'Following',
    body: 'Stores you follow — see their new arrivals and announcements first.',
  },
  {
    href: '/account/addresses',
    title: 'Addresses',
    body: 'Saved shipping addresses used at checkout.',
  },
  {
    href: '/account/notifications',
    title: 'Notifications',
    body: 'Order updates, seller chat replies, and store announcements.',
  },
];

export default function AccountPage() {
  const { user, profile, loading } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || loading) {
    return (
      <div className="py-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="mt-4 h-32 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-14">
        <EmptyState
          title="Sign in to view your account"
          description="Your orders, wishlist, followed stores, and notifications live here once you're signed in."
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
      <p className="mt-1 flex items-center gap-2 text-sm text-zinc-500">
        {profile?.email}
        {profile?.role === 'super_admin' && <Badge tone="red">Admin</Badge>}
        {profile?.role === 'seller' && <Badge tone="indigo">Seller</Badge>}
      </p>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="card-lift block">
            <Card className="h-full p-5">
              <h2 className="text-base font-semibold text-zinc-900">{l.title}</h2>
              <p className="mt-1.5 text-sm text-zinc-500">{l.body}</p>
              <p className="mt-3 text-sm font-medium text-indigo-600">Open →</p>
            </Card>
          </Link>
        ))}
      </div>

      {(profile?.role === 'seller' || profile?.role === 'super_admin') && (
        <div className="mt-8 rounded-2xl border border-indigo-100 bg-indigo-50 px-6 py-8 text-center">
          <h2 className="text-lg font-bold text-zinc-900">You&apos;re a seller</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-600">
            Manage your stores, products, chats, and storefront in the Seller Studio.
          </p>
          <Link
            href="/seller"
            className="mt-4 inline-block rounded-full bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Open Seller Studio
          </Link>
        </div>
      )}
    </div>
  );
}
