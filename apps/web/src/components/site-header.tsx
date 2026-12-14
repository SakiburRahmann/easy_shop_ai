'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Compass,
  Heart,
  Menu,
  Search,
  ShoppingCart,
  Smartphone,
  X,
} from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { Badge, Button } from '@/components/ui';
import { API_BASE_URL } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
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
import { pluralize } from '@/features/commerce/format';
import { buildOptionId, SearchSuggestPanel } from '@/components/search-suggest-panel';

/**
 * Storefront chrome v2 — the owner-directed rebuild ("entirely new polished UI,
 * like Shopify and Amazon", 12-15 directive). Structure, not a reskin:
 *
 *   [utility bar — ink band, scrolls away]  announcement · wishlist · sell · app
 *   [main row — STICKY, h-16]               logo | dominant center search (input +
 *                                           attached ink submit button) | account
 *                                           · notifications · cart
 *   [category strip — scrolls away]         Marketplace · Stores · Themes · Compare
 *                                           · Get App (accent underline on active)
 *   [mobile drawer — inside sticky header]  search (combobox) + all links
 *
 * The search combobox contract (ARIA listbox, stale-selection guard, one panel
 * instance per field, blur-close) is carried over unchanged from v1; only the
 * presentation is rebuilt. The sticky unit stays h-64px so page-level
 * `top-20` sticky offsets keep working.
 */

const NAV_LINKS = [
  { href: '/', label: 'Marketplace' },
  { href: '/stores', label: 'Stores' },
  { href: '/themes', label: 'Themes' },
  { href: '/compare', label: 'Compare' },
  { href: '/app', label: 'Get App', isApp: true },
] as const;

const ANNOUNCEMENT =
  'Free shipping for standard orders over $100 · Independent brands · AI-guided merchandising';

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
  // Which search field (desktop bar | mobile drawer) currently owns the
  // combobox - only that field renders its suggest panel, so there is never a
  // hidden duplicate listbox in the DOM.
  const [suggestField, setSuggestField] = useState<'desktop' | 'mobile' | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const mobileSearchBoxRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  // One suggest-panel instance per search field (desktop bar + mobile drawer);
  // unique id scopes keep option/listbox/status ids collision-free in the DOM.
  const desktopScope = useId();
  const mobileScope = useId();

  const cleanQuery = useMemo(() => normalizeSuggestQuery(query), [query]);
  const flatOptions = useMemo(() => flattenSuggestOptions(suggestions), [suggestions]);
  const activeOption =
    activeIndex >= 0 && activeIndex < flatOptions.length ? flatOptions[activeIndex] : null;
  const showSuggestPopover = suggestOpen && shouldFetchSuggestions(query);
  const hasSuggestions = hasAnySuggestions(suggestions);
  // Announced through each instance's polite status region; empty while the
  // popover is closed so the live regions stay silent.
  const statusMessage = showSuggestPopover
    ? suggestStatusMessage(suggestLoading, flatOptions.length)
    : '';

  useEffect(() => {
    setSuggestOpen(false);
    setMobileOpen(false);
    setActiveIndex(-1);
    setSuggestField(null);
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
    setSuggestField(null);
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
    <>
      {/* Utility bar — ink band, scrolls away (Amazon pattern). Not sticky. */}
      <div className="bg-ink text-zinc-300">
        <div className="mx-auto flex h-9 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <p className="truncate text-xs">{ANNOUNCEMENT}</p>
          <div className="hidden items-center gap-5 text-xs font-medium md:flex">
            <Link
              href="/wishlist"
              className="inline-flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-white"
            >
              <Heart className="h-3.5 w-3.5" aria-hidden />
              Wishlist
            </Link>
            <Link
              href="/sell"
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Sell on EasyShop AI
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-white"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden />
              Get the app
            </Link>
          </div>
        </div>
      </div>

      <header
        className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur transition-shadow duration-200 ${
          scrolled
            ? 'border-zinc-200 shadow-[0_6px_20px_-12px_rgb(24_24_27/0.25)]'
            : 'border-zinc-200/70'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 min-[380px]:gap-3 min-[380px]:px-4 sm:gap-5 sm:px-6">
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
              className="font-display text-lg font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 transition-opacity hover:opacity-85 min-[380px]:text-xl"
            >
              EasyShop<span className="text-accent">AI</span>
            </Link>
          </div>

          {/* Dominant center search — the Amazon-pattern main bar (md+). */}
          <div
            ref={searchBoxRef}
            className="relative mx-auto hidden min-w-44 flex-1 max-w-2xl md:block"
            onBlur={handleSearchBoxBlur}
          >
            <form onSubmit={submitSearch}>
              <div className="relative flex">
                <input
                  ref={desktopInputRef}
                  type="search"
                  role="combobox"
                  aria-expanded={showSuggestPopover}
                  aria-controls={
                    showSuggestPopover && hasSuggestions
                      ? `${desktopScope}-listbox`
                      : undefined
                  }
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeOption
                      ? buildOptionId(desktopScope, activeOption.id)
                      : undefined
                  }
                  value={query}
                  onFocus={() => {
                    setSuggestField('desktop');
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
                  className="header-search-input h-11 w-full rounded-l-lg border border-zinc-300 border-r-0 bg-zinc-50 pr-9 pl-10 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-500 focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/15"
                  aria-label="Search the marketplace"
                />
                <button
                  type="submit"
                  aria-label="Search"
                  className="btn-motion press inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-r-lg bg-ink text-white transition-colors hover:bg-ink-strong"
                >
                  <Search className="h-5 w-5" aria-hidden />
                </button>
                <Search
                  className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-zinc-400"
                  aria-hidden
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSuggestOpen(false);
                      setActiveIndex(-1);
                      setSuggestField(null);
                      desktopInputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="absolute top-1/2 right-[3.25rem] flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </div>
            </form>

            <AnimatePresence>
              {showSuggestPopover && suggestField === 'desktop' && (
                <SearchSuggestPanel
                  idScope={desktopScope}
                  suggestions={suggestions}
                  loading={suggestLoading}
                  cleanQuery={cleanQuery}
                  statusMessage={statusMessage}
                  activeOptionId={
                    activeOption ? buildOptionId(desktopScope, activeOption.id) : null
                  }
                  onOptionNavigate={() => setSuggestOpen(false)}
                />
              )}
            </AnimatePresence>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('esai:open-platform-ai'))}
              className="btn-motion hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 hover:border-ink hover:text-ink sm:inline-flex"
              title="Open Shop Guide assistant"
              aria-label="Open Platform AI shopping assistant"
            >
              <Compass className="h-4 w-4 text-accent" aria-hidden />
              <span>Shop Guide</span>
            </button>

            <NotificationBell />

            <Link
              href="/cart"
              className="btn-motion relative flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              aria-label={`Cart, ${pluralize(totalItems, 'item')}`}
            >
              <ShoppingCart className="h-5 w-5" aria-hidden />
              <span className="hidden text-sm xl:inline">Cart</span>
              {totalItems > 0 && (
                <span
                  key={totalItems}
                  className="pop-in absolute -top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-md bg-ink px-1 text-xs font-bold tabular-nums text-white xl:right-1"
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
                <div
                  ref={mobileSearchBoxRef}
                  className="relative"
                  onBlur={handleSearchBoxBlur}
                >
                  <input
                    ref={mobileInputRef}
                    type="search"
                    role="combobox"
                    aria-expanded={showSuggestPopover}
                    aria-controls={
                      showSuggestPopover && hasSuggestions
                        ? `${mobileScope}-listbox`
                        : undefined
                    }
                    aria-autocomplete="list"
                    aria-activedescendant={
                      activeOption ? buildOptionId(mobileScope, activeOption.id) : undefined
                    }
                    value={query}
                    onFocus={() => {
                      setSuggestField('mobile');
                      if (shouldFetchSuggestions(query)) setSuggestOpen(true);
                    }}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSuggestOpen(true);
                      // Stale-selection guard: the highlighted option belongs to
                      // the previous query (Enter must not follow a ghost).
                      setActiveIndex(-1);
                    }}
                    onKeyDown={handleSearchKeyDown}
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
                        setSuggestOpen(false);
                        setActiveIndex(-1);
                        setSuggestField(null);
                        mobileInputRef.current?.focus();
                      }}
                      aria-label="Clear mobile search query"
                      className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-500 hover:text-zinc-900"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                  <AnimatePresence>
                    {mobileOpen && showSuggestPopover && suggestField === 'mobile' && (
                      <SearchSuggestPanel
                        idScope={mobileScope}
                        suggestions={suggestions}
                        loading={suggestLoading}
                        cleanQuery={cleanQuery}
                        statusMessage={statusMessage}
                        activeOptionId={
                          activeOption ? buildOptionId(mobileScope, activeOption.id) : null
                        }
                        onOptionNavigate={() => setSuggestOpen(false)}
                      />
                    )}
                  </AnimatePresence>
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

      {/* Category strip — dense chrome nav under the main bar; scrolls away so
          the sticky unit stays 64px (page-level top-20 offsets unaffected). */}
      <nav
        className="hidden border-b border-zinc-200/70 bg-white lg:block"
        aria-label="Categories"
      >
        <div className="mx-auto flex h-10 max-w-7xl items-center gap-1 px-4 sm:px-6">
          {NAV_LINKS.map((link) => {
            const active = isNavActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex h-10 items-center gap-1.5 px-3 text-sm font-medium whitespace-nowrap transition-colors ${
                  active ? 'text-ink' : 'text-zinc-600 hover:text-ink'
                }`}
              >
                {'isApp' in link && link.isApp ? (
                  <Smartphone className="h-3.5 w-3.5 text-accent" aria-hidden />
                ) : null}
                {link.label}
                {active ? (
                  <motion.span
                    layoutId={prefersReducedMotion ? undefined : 'header-nav-underline'}
                    className="absolute right-3 bottom-0 left-3 h-0.5 bg-accent"
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  />
                ) : null}
              </Link>
            );
          })}
          <span className="mx-1 h-4 w-px bg-zinc-200" aria-hidden />
          <Link
            href="/wishlist"
            className="inline-flex h-10 items-center gap-1.5 px-3 text-sm font-medium text-zinc-600 transition-colors hover:text-ink"
          >
            <Heart className="h-3.5 w-3.5 text-accent" aria-hidden />
            Wishlist
          </Link>
        </div>
      </nav>
    </>
  );
}
