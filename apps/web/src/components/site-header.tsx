'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Compass,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Smartphone,
  Store,
  X,
} from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { Badge, Button } from '@/components/ui';
import { formatMoney } from '@/features/commerce/format';
import { API_BASE_URL } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { thumbnailUrl } from '@/lib/img-variants';
import { shouldShowSellerStudioNav } from '@/lib/marketplace-helpers';
import {
  EMPTY_SUGGEST_RESPONSE,
  flattenSuggestOptions,
  hasAnySuggestions,
  normalizeSuggestPayload,
  normalizeSuggestQuery,
  shouldFetchSuggestions,
  stepSuggestIndex,
  suggestStatusMessage,
  type SuggestResponse,
} from '@/lib/search-suggest';

const NAV_LINKS = [
  { href: '/', label: 'Marketplace' },
  { href: '/stores', label: 'Stores' },
  { href: '/compare', label: 'Compare' },
  { href: '/app', label: 'Get App', isApp: true },
] as const;

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const prefersReducedMotion = useReducedMotion();
  const { totalItems } = useCart();
  const { profile, user, signOut } = useAuth();

  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestResponse>(EMPTY_SUGGEST_RESPONSE);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const productsLabelId = useId();
  const storesLabelId = useId();

  const cleanQuery = useMemo(() => normalizeSuggestQuery(query), [query]);
  const flatOptions = useMemo(() => flattenSuggestOptions(suggestions), [suggestions]);
  const activeOption =
    activeIndex >= 0 && activeIndex < flatOptions.length ? flatOptions[activeIndex] : null;
  const showSuggestPopover = suggestOpen && shouldFetchSuggestions(query);
  const hasSuggestions = hasAnySuggestions(suggestions);
  // Announced through the polite status region; empty while the popover is
  // closed so the live region stays silent.
  const statusMessage = showSuggestPopover
    ? suggestStatusMessage(suggestLoading, flatOptions.length)
    : '';

  useEffect(() => {
    setSuggestOpen(false);
    setMobileOpen(false);
    setActiveIndex(-1);
  }, [pathname]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSuggestOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!shouldFetchSuggestions(query)) {
      setSuggestions(EMPTY_SUGGEST_RESPONSE);
      setSuggestLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggestLoading(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/v1/search/suggest?q=${encodeURIComponent(cleanQuery)}&limit=5`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          if (!controller.signal.aborted) {
            setSuggestions(EMPTY_SUGGEST_RESPONSE);
          }
          return;
        }
        const json = (await res.json()) as { ok?: boolean; data?: unknown };
        if (!controller.signal.aborted && json?.ok) {
          setSuggestions(normalizeSuggestPayload(json.data));
          setActiveIndex(-1);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions(EMPTY_SUGGEST_RESPONSE);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSuggestLoading(false);
        }
      }
    }, 210);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, cleanQuery]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (activeOption) {
      setSuggestOpen(false);
      setMobileOpen(false);
      router.push(activeOption.href);
      return;
    }
    const target = query.trim();
    if (target) {
      setSuggestOpen(false);
      setMobileOpen(false);
      router.push(`/search?q=${encodeURIComponent(target)}`);
    } else {
      router.push('/search');
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setSuggestOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showSuggestPopover || flatOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => stepSuggestIndex(prev, 1, flatOptions.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => stepSuggestIndex(prev, -1, flatOptions.length));
    }
  }

  function closeSuggest() {
    setSuggestOpen(false);
    setActiveIndex(-1);
  }

  /**
   * ARIA combobox contract: the listbox closes when focus leaves the combobox
   * element. Keyboard Tab-out used to leave the popover dangling open (only
   * mousedown-outside was handled); blur with a relatedTarget outside the
   * container now closes it. Moves inside the container (input -> clear button
   * -> option links) keep it open.
   */
  function handleSearchBoxBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      closeSuggest();
    }
  }

  function isNavActive(href: string) {
    return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur transition-shadow duration-200 ${
        scrolled
          ? 'border-zinc-200 shadow-[0_6px_20px_-12px_rgb(24_24_27/0.25)]'
          : 'border-zinc-200/70'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-5 sm:px-6">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="btn-motion inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 lg:hidden"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link
            href="/"
            className="font-display text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 transition-opacity hover:opacity-85"
          >
            EasyShop<span className="text-accent">AI</span>
          </Link>
        </div>

        <nav className="hidden items-center gap-5 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => {
            const active = isNavActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex items-center gap-1.5 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'text-zinc-950' : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {'isApp' in link && link.isApp ? (
                  <Smartphone className="h-3.5 w-3.5 text-accent" aria-hidden />
                ) : null}
                {link.label}
                {active ? (
                  <motion.span
                    layoutId={prefersReducedMotion ? undefined : 'header-nav-underline'}
                    className="absolute right-0 -bottom-0.5 left-0 h-0.5 bg-accent"
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div
          ref={searchBoxRef}
          className="relative mx-auto hidden min-w-44 flex-1 max-w-md md:block"
          onBlur={handleSearchBoxBlur}
        >
          <form onSubmit={submitSearch}>
            <div className="relative">
              <input
                ref={desktopInputRef}
                type="search"
                role="combobox"
                aria-expanded={showSuggestPopover}
                aria-controls={
                  showSuggestPopover && hasSuggestions ? listboxId : undefined
                }
                aria-autocomplete="list"
                aria-activedescendant={activeOption ? activeOption.id : undefined}
                value={query}
                onFocus={() => {
                  if (shouldFetchSuggestions(query)) setSuggestOpen(true);
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSuggestOpen(true);
                  // The highlighted suggestion belongs to the previous query;
                  // entering while it lingers would navigate to the OLD target.
                  setActiveIndex(-1);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search products, stores, brands…"
                className="header-search-input h-10 w-full rounded-lg border border-zinc-300 bg-zinc-50 pr-9 pl-10 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-500 focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/15"
                aria-label="Search the marketplace"
              />
              <Search
                className="pointer-events-none absolute top-2.5 left-3.5 h-5 w-5 text-zinc-500"
                aria-hidden
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSuggestOpen(false);
                    setActiveIndex(-1);
                    desktopInputRef.current?.focus();
                  }}
                  aria-label="Clear search query"
                  className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
          </form>

          <AnimatePresence>
            {showSuggestPopover && (
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute right-0 left-0 top-full z-50 mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl"
              >
                <p aria-live="polite" role="status" className="sr-only">
                  {statusMessage}
                </p>
                {suggestLoading && !hasSuggestions ? (
                  <p className="px-4 py-3 text-xs text-zinc-500">Searching catalog…</p>
                ) : !hasSuggestions ? (
                  <div className="px-4 py-3 text-xs text-zinc-500">
                    No instant matches for &ldquo;{cleanQuery}&rdquo;. Press Enter to run full
                    search.
                  </div>
                ) : (
                  <div
                    id={listboxId}
                    role="listbox"
                    aria-label="Search suggestions"
                    className="max-h-96 divide-y divide-zinc-100 overflow-y-auto"
                  >
                    {suggestions.products.length > 0 && (
                      <div
                        role="group"
                        aria-labelledby={productsLabelId}
                        className="p-2"
                      >
                        <p
                          id={productsLabelId}
                          className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
                        >
                          Products
                        </p>
                        {suggestions.products.map((product) => {
                          const optionId = `product:${product.id}`;
                          const isSelected = activeOption?.id === optionId;
                          return (
                            <Link
                              key={product.id}
                              id={optionId}
                              role="option"
                              aria-selected={isSelected}
                              href={`/product/${encodeURIComponent(product.slug)}`}
                              onClick={() => setSuggestOpen(false)}
                              className={`flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors ${
                                isSelected ? 'bg-accent-soft text-zinc-950' : 'hover:bg-zinc-50'
                              }`}
                            >
                              {product.image ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={thumbnailUrl(product.image, 120)}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-9 w-9 shrink-0 rounded border border-zinc-200 object-cover"
                                />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-100 text-zinc-500">
                                  <Package className="h-4 w-4" aria-hidden />
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-zinc-900">
                                  {product.title}
                                </p>
                                <p className="truncate text-xs text-zinc-500">
                                  {product.storeName || product.brand || 'EasyShop catalog'}
                                </p>
                              </div>
                              <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-900">
                                {formatMoney(product.priceCents)}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}

                    {suggestions.stores.length > 0 && (
                      <div role="group" aria-labelledby={storesLabelId} className="p-2">
                        <p
                          id={storesLabelId}
                          className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
                        >
                          Stores
                        </p>
                        {suggestions.stores.map((store) => {
                          const optionId = `store:${store.id}`;
                          const isSelected = activeOption?.id === optionId;
                          return (
                            <Link
                              key={store.id}
                              id={optionId}
                              role="option"
                              aria-selected={isSelected}
                              href={`/store/${encodeURIComponent(store.slug)}`}
                              onClick={() => setSuggestOpen(false)}
                              className={`flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors ${
                                isSelected ? 'bg-accent-soft text-zinc-950' : 'hover:bg-zinc-50'
                              }`}
                            >
                              {store.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={thumbnailUrl(store.logoUrl, 96)}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-8 w-8 shrink-0 rounded border border-zinc-200 object-cover"
                                />
                              ) : (
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-100 text-zinc-500">
                                  <Store className="h-4 w-4" aria-hidden />
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-zinc-900">
                                  {store.name}
                                </p>
                                {store.tagline ? (
                                  <p className="truncate text-xs text-zinc-500">{store.tagline}</p>
                                ) : null}
                              </div>
                              <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                                {store.productCount} items
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <Link
                  href={`/search?q=${encodeURIComponent(cleanQuery)}`}
                  onClick={() => setSuggestOpen(false)}
                  className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50 px-4 py-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-strong"
                >
                  <span>View all results for &ldquo;{cleanQuery}&rdquo;</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href="/app"
            className="btn-motion inline-flex h-8 items-center gap-1 rounded-lg border border-accent-border bg-accent-soft px-2 text-xs font-medium text-accent hover:bg-accent hover:text-white sm:h-9 sm:px-2.5 lg:hidden whitespace-nowrap shrink-0"
            aria-label="Get Android app"
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden />
            <span>App</span>
          </Link>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
            className="btn-motion hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 hover:border-ink hover:text-ink sm:inline-flex"
            title="Open Shop Guide assistant"
          >
            <Compass className="h-4 w-4 text-accent" aria-hidden />
            <span>Shop Guide</span>
          </button>

          <NotificationBell />

          <Link
            href="/cart"
            className="btn-motion relative flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            aria-label={`Cart, ${totalItems} items`}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden />
            {totalItems > 0 && (
              <span
                key={totalItems}
                className="pop-in absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-md bg-ink px-1 text-xs font-bold tabular-nums text-white"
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
                className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 xl:block"
              >
                Orders
              </Link>
              <Link
                href="/account"
                className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 sm:block"
              >
                {profile?.fullName?.split(' ')[0] ?? 'Account'}
              </Link>
              {shouldShowSellerStudioNav(profile) ? (
                <Link
                  href="/seller"
                  className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:border-ink sm:block"
                >
                  Seller Studio
                </Link>
              ) : (
                <Link
                  href="/sell"
                  className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:border-zinc-400 lg:block"
                >
                  Sell
                </Link>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="whitespace-nowrap shrink-0"
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link
                href="/sell"
                className="btn-motion hidden whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 xl:block"
              >
                Sell
              </Link>
              <Link
                href="/login"
                className="btn-motion whitespace-nowrap shrink-0 rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 sm:px-3"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="btn-motion hidden h-8 items-center justify-center whitespace-nowrap shrink-0 rounded-lg bg-ink px-3 text-sm font-medium text-white hover:bg-zinc-800 sm:inline-flex"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-zinc-200 bg-white px-4 py-3 lg:hidden"
          >
            <form onSubmit={submitSearch} className="mb-3 md:hidden">
              <div className="relative">
                <input
                  ref={mobileInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search products, stores, brands…"
                  className="header-search-input h-10 w-full rounded-lg border border-zinc-300 bg-zinc-50 pr-9 pl-10 text-sm outline-none transition focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/15"
                  aria-label="Mobile search"
                />
                <Search
                  className="pointer-events-none absolute top-2.5 left-3.5 h-5 w-5 text-zinc-500"
                  aria-hidden
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      mobileInputRef.current?.focus();
                    }}
                    aria-label="Clear mobile search query"
                    className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-500 hover:text-zinc-900"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </div>
            </form>
            <div className="flex flex-wrap gap-2">
              {NAV_LINKS.map((link) => {
                const active = isNavActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-accent-soft text-accent-strong'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    {'isApp' in link && link.isApp ? (
                      <Smartphone className="h-3.5 w-3.5 text-accent" aria-hidden />
                    ) : null}
                    {link.label}
                  </Link>
                );
              })}
              {user ? (
                <>
                  <Link
                    href="/orders"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Orders
                  </Link>
                  <Link
                    href="/wishlist"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Wishlist
                  </Link>
                  <Link
                    href="/account"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Account
                  </Link>
                  {shouldShowSellerStudioNav(profile) ? (
                    <Link
                      href="/seller"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
                    >
                      Seller Studio
                    </Link>
                  ) : (
                    <Link
                      href="/sell"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                    >
                      Become a seller
                    </Link>
                  )}
                  {profile?.role === 'super_admin' && (
                    <Link
                      href="/admin"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                    >
                      Admin console
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <Link
                    href="/sell"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Become a seller
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-white"
                  >
                    Create account
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  window.dispatchEvent(new CustomEvent('esai:open-platform-ai'));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                <Compass className="h-3.5 w-3.5 text-accent" aria-hidden />
                Shop Guide
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
