'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, MessageSquare, Search, ShoppingCart, X } from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { Badge, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { shouldShowSellerStudioNav } from '@/lib/marketplace-helpers';

const NAV_LINKS = [
  { href: '/', label: 'Marketplace' },
  { href: '/stores', label: 'Browse Stores' },
  { href: '/search', label: 'Search' },
  { href: '/compare', label: 'Compare' },
];

export function SiteHeader() {
  const router = useRouter();
  const { totalItems } = useCart();
  const { profile, user, signOut } = useAuth();
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Header gains a soft shadow once the page scrolls — depth cue that pairs
  // with the sticky blur (motion wave 3).
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) {
      setMobileOpen(false);
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  }

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur transition-shadow duration-200 ${
        scrolled ? 'border-zinc-200 shadow-[0_6px_20px_-12px_rgb(24_24_27/0.25)]' : 'border-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 lg:hidden"
          aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        <Link href="/" className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight whitespace-nowrap">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink text-sm font-black text-white">
            ES
          </span>
          <span className="hidden sm:inline">
            EasyShop<span className="text-accent">AI</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <form onSubmit={submitSearch} className="mx-auto hidden min-w-48 flex-1 max-w-sm md:block xl:max-w-md">
          <div className="relative">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, stores, categories…"
              className="h-10 w-full rounded-lg border border-zinc-300 bg-zinc-50 pr-4 pl-10 text-sm outline-none transition focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/15"
              aria-label="Search the marketplace"
            />
            <Search className="absolute top-2.5 left-3.5 h-5 w-5 text-zinc-500" aria-hidden />
          </div>
        </form>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
            className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-ink px-3.5 text-sm font-medium text-white transition-colors hover:bg-ink-strong"
            title="Ask the Platform AI assistant"
          >
            <MessageSquare className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">AI Assistant</span>
          </button>

          <NotificationBell />

          <Link
            href="/cart"
            className="relative flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            aria-label={`Cart, ${totalItems} items`}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden />
            {totalItems > 0 && (
              <span
                key={totalItems}
                className="pop-in absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-xs font-bold text-white"
              >
                {totalItems > 99 ? '99+' : totalItems}
              </span>
            )}
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5">
              {profile?.role === 'super_admin' && (
                <Link href="/admin" className="hidden sm:inline-flex">
                  <Badge tone="red">Admin</Badge>
                </Link>
              )}
              <Link
                href="/orders"
                className="hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 xl:block"
              >
                Orders
              </Link>
              <Link
                href="/account"
                className="hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 sm:block"
              >
                {profile?.fullName?.split(' ')[0] ?? 'Account'}
              </Link>
              {shouldShowSellerStudioNav(profile) ? (
                <Link
                  href="/seller"
                  className="hidden whitespace-nowrap shrink-0 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 sm:block"
                >
                  Seller Studio
                </Link>
              ) : (
                <Link
                  href="/sell"
                  className="hidden whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 lg:block"
                >
                  Sell
                </Link>
              )}
              <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link
                href="/sell"
                className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 lg:block"
              >
                Sell
              </Link>
              <Link
                href="/login"
                className="btn-motion whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Sign in
              </Link>
              <Button size="sm" className="hidden whitespace-nowrap shrink-0 sm:inline-flex" onClick={() => router.push('/register')}>
                Sign up
              </Button>
            </div>
          )}
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-zinc-200 bg-white px-4 py-3 lg:hidden">
          <form onSubmit={submitSearch} className="mb-3 md:hidden">
            <div className="relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, stores, categories…"
                className="h-10 w-full rounded-lg border border-zinc-300 bg-zinc-50 pr-4 pl-10 text-sm outline-none transition focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/15"
                aria-label="Mobile search"
              />
              <Search className="absolute top-2.5 left-3.5 h-5 w-5 text-zinc-500" aria-hidden />
            </div>
          </form>
          <div className="flex flex-wrap gap-2">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                {link.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link href="/orders" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                  Orders
                </Link>
                <Link href="/wishlist" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                  Wishlist
                </Link>
                <Link href="/account" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                  Account
                </Link>
                {shouldShowSellerStudioNav(profile) ? (
                  <Link href="/seller" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
                    Seller Studio
                  </Link>
                ) : (
                  <Link href="/sell" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                    Become a seller
                  </Link>
                )}
                {profile?.role === 'super_admin' && (
                  <Link href="/admin" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50">
                    Admin console
                  </Link>
                )}
              </>
            ) : (
              <Link href="/sell" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                Become a seller
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
