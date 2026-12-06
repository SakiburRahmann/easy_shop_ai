'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Compass, Menu, Search, ShoppingBag, Store, X } from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { Button } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import {
  hasAnySuggestions,
  normalizeSuggestQuery,
  shouldFetchSuggestions,
  type SearchSuggestPayload,
} from '@/lib/search-suggest';
import { formatCents } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/', label: 'Marketplace' },
  { href: '/stores', label: 'Stores' },
  { href: '/search', label: 'Search' },
  { href: '/compare', label: 'Compare' },
];

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const { totalItems } = useCart();
  const { profile, user, signOut } = useAuth();
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [suggest, setSuggest] = useState<SearchSuggestPayload | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!shouldFetchSuggestions(query)) {
      setSuggest(null);
      return;
    }
    const clean = normalizeSuggestQuery(query);
    let cancelled = false;
    const timer = setTimeout(() => {
      apiGet<SearchSuggestPayload>('/search/suggest', { q: clean, limit: 5 })
        .then(({ data }) => {
          if (!cancelled && hasAnySuggestions(data)) {
            setSuggest(data);
            setSuggestOpen(true);
          } else if (!cancelled) {
            setSuggest(null);
          }
        })
        .catch(() => {
          if (!cancelled) setSuggest(null);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeSuggestQuery(query);
    if (clean) {
      setMobileOpen(false);
      setSuggestOpen(false);
      router.push(`/search?q=${encodeURIComponent(clean)}`);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#E4E2DC] bg-[#F8F7F4]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:gap-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-stone-700 hover:bg-stone-200/70 lg:hidden"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link
            href="/"
            className="font-display text-xl font-semibold tracking-tight text-stone-950 whitespace-nowrap shrink-0"
          >
            EasyShop
          </Link>
        </div>

        <nav className="hidden items-center gap-6 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => {
            const active = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`border-b-2 py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-stone-950 text-stone-950'
                    : 'border-transparent text-stone-600 hover:border-stone-300 hover:text-stone-950'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div ref={searchWrapRef} className="relative mx-auto hidden min-w-48 flex-1 max-w-sm md:block xl:max-w-md">
          <form onSubmit={submitSearch}>
            <div className="relative">
              <input
                type="search"
                value={query}
                onFocus={() => {
                  if (hasAnySuggestions(suggest)) setSuggestOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSuggestOpen(false);
                }}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, stores, categories…"
                className="h-9 w-full rounded-md border border-stone-300 bg-white pr-4 pl-9 text-sm text-stone-900 placeholder:text-stone-400 outline-none transition focus:border-stone-950"
                aria-label="Search the marketplace"
              />
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-stone-400" aria-hidden />
            </div>
          </form>

          {suggestOpen && suggest && hasAnySuggestions(suggest) && (
            <div
              role="listbox"
              aria-label="Search suggestions"
              className="absolute top-11 right-0 left-0 z-50 overflow-hidden rounded-lg border border-[#E4E2DC] bg-white shadow-lg"
            >
              {suggest.products.length > 0 && (
                <div className="p-2">
                  <p className="px-2 py-1 text-[11px] font-medium tracking-wide text-stone-400">
                    Products
                  </p>
                  {suggest.products.map((item) => (
                    <Link
                      key={item.id}
                      href={`/product/${item.slug}`}
                      onClick={() => setSuggestOpen(false)}
                      className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-stone-50"
                    >
                      <span className="min-w-0 truncate font-medium text-stone-900">{item.title}</span>
                      <span className="font-tabular shrink-0 text-xs font-semibold text-stone-700">
                        {formatCents(item.priceCents)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {suggest.stores.length > 0 && (
                <div className="border-t border-stone-100 p-2">
                  <p className="px-2 py-1 text-[11px] font-medium tracking-wide text-stone-400">
                    Stores
                  </p>
                  {suggest.stores.map((st) => (
                    <Link
                      key={st.id}
                      href={`/store/${st.slug}`}
                      onClick={() => setSuggestOpen(false)}
                      className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-stone-50"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-stone-900">
                        <Store className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden />
                        <span className="truncate">{st.name}</span>
                      </span>
                      <span className="font-tabular shrink-0 text-xs text-stone-500">
                        {st.productCount} items
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              <div className="border-t border-stone-100 bg-stone-50 px-3 py-2">
                <Link
                  href={`/search?q=${encodeURIComponent(normalizeSuggestQuery(query))}`}
                  onClick={() => setSuggestOpen(false)}
                  className="block text-xs font-medium text-[#14533C] hover:underline"
                >
                  See all results for “{normalizeSuggestQuery(query)}” →
                </Link>
              </div>
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 transition-colors hover:border-stone-900 hover:bg-stone-50"
            title="Open shopping guide"
          >
            <Compass className="h-4 w-4 text-[#14533C]" aria-hidden />
            <span className="hidden sm:inline">Shop Guide</span>
          </button>

          <NotificationBell />

          <Link
            href="/cart"
            className="relative flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-stone-800 hover:bg-stone-200/60"
            aria-label={`Cart, ${totalItems} items`}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden />
            <span className="hidden text-sm xl:inline">Bag</span>
            {totalItems > 0 && (
              <span className="font-tabular inline-flex h-5 min-w-5 items-center justify-center rounded bg-stone-950 px-1.5 text-[11px] font-semibold text-white">
                {totalItems > 99 ? '99+' : totalItems}
              </span>
            )}
          </Link>

          {user ? (
            <div className="flex items-center gap-2">
              {profile?.role === 'super_admin' && (
                <Link
                  href="/admin"
                  className="hidden whitespace-nowrap shrink-0 text-xs font-semibold text-red-700 underline-offset-4 hover:underline sm:inline"
                >
                  Admin
                </Link>
              )}
              <Link
                href="/orders"
                className="hidden whitespace-nowrap shrink-0 px-1.5 py-1.5 text-sm font-medium text-stone-700 underline-offset-4 hover:text-stone-950 hover:underline xl:block"
              >
                Orders
              </Link>
              <Link
                href="/account"
                className="hidden whitespace-nowrap shrink-0 px-1.5 py-1.5 text-sm font-medium text-stone-700 underline-offset-4 hover:text-stone-950 hover:underline sm:block"
              >
                {profile?.fullName?.split(' ')[0] ?? 'Account'}
              </Link>
              {profile && profile.role !== 'customer' ? (
                <Link
                  href="/seller"
                  className="hidden whitespace-nowrap shrink-0 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-900 hover:border-stone-900 sm:block"
                >
                  Studio
                </Link>
              ) : (
                <Link
                  href="/sell"
                  className="hidden whitespace-nowrap shrink-0 px-1.5 py-1.5 text-sm font-medium text-stone-700 underline-offset-4 hover:text-stone-950 hover:underline lg:block"
                >
                  Sell
                </Link>
              )}
              <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/sell"
                className="hidden whitespace-nowrap shrink-0 px-1.5 py-1.5 text-sm font-medium text-stone-600 underline-offset-4 hover:text-stone-950 hover:underline lg:block"
              >
                Sell
              </Link>
              <Link
                href="/login"
                className="whitespace-nowrap shrink-0 px-2 py-1.5 text-sm font-medium text-stone-700 underline-offset-4 hover:text-stone-950 hover:underline"
              >
                Sign in
              </Link>
              <Button size="sm" className="hidden sm:inline-flex" onClick={() => router.push('/register')}>
                Join
              </Button>
            </div>
          )}
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E4E2DC] bg-white px-4 py-3 lg:hidden">
          <form onSubmit={submitSearch} className="mb-3 md:hidden">
            <div className="relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, stores, categories…"
                className="h-10 w-full rounded-md border border-stone-300 bg-stone-50 pr-4 pl-9 text-sm outline-none focus:border-stone-950 focus:bg-white"
                aria-label="Mobile search"
              />
              <Search className="absolute top-3 left-3 h-4 w-4 text-stone-400" aria-hidden />
            </div>
          </form>
          <div className="flex flex-wrap gap-2">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                {link.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link href="/orders" onClick={() => setMobileOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
                  Orders
                </Link>
                <Link href="/wishlist" onClick={() => setMobileOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
                  Wishlist
                </Link>
                <Link href="/account" onClick={() => setMobileOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
                  Account
                </Link>
                <Link href="/seller" onClick={() => setMobileOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-[#14533C] hover:bg-stone-100">
                  Seller Studio
                </Link>
              </>
            ) : (
              <Link href="/sell" onClick={() => setMobileOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
                Become a seller
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
