'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Heart, LayoutDashboard, MapPin, Package, ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { SignInPanel } from './sign-in-panel';
import { LoadingBlock, PageContainer } from './primitives';

/**
 * Navigation for the commerce screens plus the sign-in gate they share.
 *
 * The root layout on `main` has no site header yet; this slim bar keeps the
 * cart, orders, wishlist and account reachable in the meantime. Lane 3a's site
 * header can replace it later without touching the pages.
 */
export function CommercePage({ children }: { children: ReactNode }) {
  const { user, profile, loading, signOut } = useAuth();
  const { totalItems } = useCart();
  const [signingIn, setSigningIn] = useState(false);
  const isAdmin = profile?.role === 'super_admin';

  const links = [
    { href: '/cart', label: 'Cart', icon: ShoppingBag, badge: totalItems > 0 ? totalItems : null },
    ...(user
      ? [
          { href: '/orders', label: 'Orders', icon: Package, badge: null as number | null },
          { href: '/wishlist', label: 'Wishlist', icon: Heart, badge: null as number | null },
          { href: '/account/addresses', label: 'Account', icon: MapPin, badge: null as number | null },
          { href: '/stores', label: 'Stores', icon: Store, badge: null as number | null },
          ...(isAdmin ? [{ href: '/admin', label: 'Admin', icon: ShieldCheck, badge: null as number | null }] : []),
          ...(profile?.role === 'seller' || profile?.role === 'super_admin'
            ? [{ href: '/seller', label: 'Seller dashboard', icon: LayoutDashboard, badge: null as number | null }]
            : []),
        ]
      : [{ href: '/stores', label: 'Stores', icon: Store, badge: null as number | null }]),
  ];

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-[#faf9f7]/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="font-serif text-lg tracking-tight text-stone-950">
            EasyShop <span className="italic">AI</span>
          </Link>
          <nav className="order-3 flex w-full items-center gap-1 overflow-x-auto md:order-2 md:w-auto md:flex-1" aria-label="Commerce">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-stone-600 transition hover:bg-stone-100 hover:text-stone-950"
              >
                <link.icon className="h-4 w-4" />
                {link.label}
                {link.badge ? (
                  <span className="rounded-full bg-stone-950 px-1.5 text-[11px] font-medium leading-5 text-white">{link.badge}</span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className="order-2 ml-auto flex items-center gap-2 md:order-3">
            {loading ? (
              <span className="h-8 w-20 animate-pulse rounded-full bg-stone-200" />
            ) : user ? (
              <>
                <span className="hidden max-w-40 truncate text-sm text-stone-600 sm:block">{profile?.fullName || user.email}</span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setSigningIn((open) => !open)}
                className="rounded-full bg-stone-950 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
              >
                {signingIn ? 'Close' : 'Sign in'}
              </button>
            )}
          </div>
        </div>
        {signingIn && !user ? (
          <div className="mx-auto w-full max-w-md px-4 pb-4">
            <SignInPanel title="Sign in to EasyShop AI" description="Your guest cart is kept and merged into your account." onSignedIn={() => setSigningIn(false)} />
          </div>
        ) : null}
      </header>
      <PageContainer>{children}</PageContainer>
    </div>
  );
}

export function RequireSignedIn({ children, title = 'Sign in to continue', description }: { children: ReactNode; title?: string; description?: string }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock rows={3} />;
  if (!user) {
    return (
      <div className="mx-auto max-w-md">
        <SignInPanel title={title} description={description} />
      </div>
    );
  }
  return <>{children}</>;
}

export function RequireSuperAdmin({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  if (loading) return <LoadingBlock rows={3} />;
  if (!user || profile?.role !== 'super_admin') {
    return (
      <div className="mx-auto max-w-md">
        <SignInPanel title="Super-admin access required" description="Sign in with a platform administrator account to open the console." />
        {user ? (
          <p className="mt-3 text-center text-sm text-stone-600">
            This account ({profile?.email ?? user.email}) is not a platform administrator.
          </p>
        ) : null}
      </div>
    );
  }
  return <>{children}</>;
}
