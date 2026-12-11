'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { Bell, Heart, LayoutDashboard, MapPin, Package, ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { LoadingBlock, PageContainer } from './primitives';

// Bundle-budget trim (RFC 004): the sign-in panel only renders inside the
// signed-out gates below, so it loads on demand instead of riding in the
// first-load JS of every commerce route. Auth `loading` starts `true`, so the
// prerendered HTML (a LoadingBlock) is unchanged.
const SignInPanel = dynamic(
  () => import('./sign-in-panel').then((m) => m.SignInPanel),
  {
    ssr: false,
    loading: () => <LoadingBlock rows={4} />, 
  }
);

/**
 * Secondary commerce navigation bar + shared sign-in/admin gates.
 * Global brand header lives in `SiteHeader` via `MarketplaceShell`, so this
 * renders only the compact customer/account tabs without duplicating the header.
 */
export function CommercePage({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const { user, profile } = useAuth();
  const { totalItems } = useCart();

  const isAdmin = profile?.role === 'super_admin';
  const links = [
    { href: '/cart', label: 'Cart', icon: ShoppingBag, badge: totalItems > 0 ? totalItems : null },
    ...(user
      ? [
          { href: '/orders', label: 'Orders', icon: Package, badge: null as number | null },
          { href: '/wishlist', label: 'Wishlist', icon: Heart, badge: null as number | null },
          { href: '/account/addresses', label: 'Addresses', icon: MapPin, badge: null as number | null },
          { href: '/account/following', label: 'Following', icon: Store, badge: null as number | null },
          { href: '/account/notifications', label: 'Notifications', icon: Bell, badge: null as number | null },
          ...(isAdmin ? [{ href: '/admin', label: 'Admin', icon: ShieldCheck, badge: null as number | null }] : []),
          ...(profile?.role === 'seller' || profile?.role === 'super_admin'
            ? [{ href: '/seller', label: 'Seller Studio', icon: LayoutDashboard, badge: null as number | null }]
            : []),
        ]
      : []),
  ];

  return (
    <div className="pt-4">
      {links.length > 1 ? (
      <nav
        className="flex flex-wrap items-center gap-1.5 border-b border-zinc-200 pb-3"
        aria-label="Commerce"
      >
        {links.map((link) => {
          const active = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-ink text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              <link.icon className="h-3.5 w-3.5" aria-hidden />
              {link.label}
              {link.badge ? (
                // Inverts on the active (ink) tab so the count stays readable;
                // keyed on the count so .pop-in replays whenever it changes.
                <span
                  key={link.badge}
                  className={`pop-in rounded-full px-1.5 text-[11px] font-semibold leading-4 ${
                    active ? 'bg-white text-ink' : 'bg-ink text-white'
                  }`}
                >
                  {link.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      ) : null}
      <PageContainer>{children}</PageContainer>
    </div>
  );
}

export function RequireSignedIn({
  children,
  title = 'Sign in to continue',
  description,
}: {
  children: ReactNode;
  title?: string;
  description?: string;
}) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock rows={3} />;
  if (!user) {
    return (
      <div className="mx-auto max-w-md py-6">
        <SignInPanel title={title} description={description} headingAs="h1" />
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
      <div className="mx-auto max-w-md py-6">
        <SignInPanel
          title="Super-admin access required"
          description="Sign in with a platform administrator account to open the console."
          headingAs="h1"
        />
        {user ? (
          <p className="mt-3 text-center text-sm text-zinc-600">
            This account ({profile?.email ?? user.email}) is not a platform administrator.
          </p>
        ) : null}
      </div>
    );
  }
  return <>{children}</>;
}
