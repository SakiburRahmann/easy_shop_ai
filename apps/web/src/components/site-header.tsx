'use client';

/**
 * Marketplace header: brand, global search, nav links, cart indicator, auth
 * state. Uses the shared auth/cart contexts from main.
 */

import { Badge, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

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

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-black text-white">
            ES
          </span>
          <span className="hidden sm:inline">
            EasyShop<span className="text-indigo-600">AI</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <form onSubmit={submitSearch} className="mx-auto hidden w-full max-w-md md:block">
          <div className="relative">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, stores, categories…"
              className="h-10 w-full rounded-full border border-zinc-300 bg-zinc-50 pr-4 pl-10 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              aria-label="Search the marketplace"
            />
            <svg
              className="absolute top-2.5 left-3.5 h-5 w-5 text-zinc-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-4.35-4.35M17 10a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
        </form>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
            className="flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-medium text-white shadow-sm transition-shadow hover:shadow-md"
            title="Ask the Platform AI assistant"
          >
            <SparkIcon />
            <span className="hidden sm:inline">AI Assistant</span>
          </button>

          <Link
            href="/cart"
            className="relative flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            aria-label={`Cart, ${totalItems} items`}
          >
            <CartIcon />
            {totalItems > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1 text-xs font-bold text-white">
                {totalItems > 99 ? '99+' : totalItems}
              </span>
            )}
          </Link>

          {user && profile ? (
            <div className="flex items-center gap-2">
              {profile.role === 'super_admin' && <Badge tone="red">Admin</Badge>}
              <Link
                href="/account"
                className="hidden rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 sm:block"
              >
                {profile.fullName?.split(' ')[0] ?? 'Account'}
              </Link>
              {profile.role !== 'customer' && (
                <Link
                  href="/dashboard"
                  className="hidden rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 sm:block"
                >
                  Sell
                </Link>
              )}
              <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link
                href="/login"
                className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Sign in
              </Link>
              <Button size="sm" className="hidden sm:inline-flex" onClick={() => router.push('/register')}>
                Sign up
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function SparkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2l1.9 5.7L19.5 9l-5.6 1.9L12 16.5l-1.9-5.6L4.5 9l5.6-1.3L12 2zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14zM5 15l.7 2 2 .7-2 .7L5 20.4l-.7-2-2-.7 2-.7L5 15z" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6a1 1 0 00.9 1.4H19m-10 3a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm9 0a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z"
      />
    </svg>
  );
}
