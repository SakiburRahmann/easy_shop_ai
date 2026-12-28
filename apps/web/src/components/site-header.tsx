'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Asterisk,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  Smartphone,
  X,
} from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { Wordmark } from '@/components/wordmark';
import { Marquee } from '@/components/motion/marquee';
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
 * Atelier header.
 *
 *   [ribbon — soot marquee]            delivery, themes, store AI, seller studio
 *   [main bar — sticky, 84→68px]       wordmark | pill search | wishlist · cart · account
 *   [nav row]                          Marketplace · Stores · Themes · Compare · Get app
 *
 * Search combobox contract unchanged: ARIA listbox, stale-selection guard,
 * keyboard navigation, blur-close, one live panel per field.
 */

const NAV_LINKS = [
  { href: '/', label: 'Marketplace' },
  { href: '/stores', label: 'Stores' },
  { href: '/themes', label: 'Themes' },
  { href: '/compare', label: 'Compare' },
  { href: '/app', label: 'Get app', isApp: true },
] as const;

const SHORTCUTS = [
  { href: '/search?sort=newest', label: 'New arrivals' },
  { href: '/search?sort=best_selling', label: 'Best sellers' },
  { href: '/search?sort=price_asc', label: 'Under budget' },
] as const;

const RIBBON = [
  'Free delivery on standard orders over $100',
  '64 storefront designs included with every shop',
  'Store AI answers buyer questions from your live catalog',
  'Independent shops — one shared checkout',
];

const drawerList = {
  hidden: {},
  show: { transition: { staggerChildren: 0.045, delayChildren: 0.08 } },
};
const drawerItem = {
  hidden: { opacity: 0, x: 24 },
  show: { opacity: 1, x: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const } },
};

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
  const [suggestField, setSuggestField] = useState<'desktop' | 'mobile' | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen]);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const mobileSearchBoxRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const desktopScope = useId();
  const mobileScope = useId();

  const cleanQuery = useMemo(() => normalizeSuggestQuery(query), [query]);
  const flatOptions = useMemo(() => flattenSuggestOptions(suggestions), [suggestions]);
  const activeOption =
    activeIndex >= 0 && activeIndex < flatOptions.length ? flatOptions[activeIndex] : null;
  const showSuggestPopover = suggestOpen && shouldFetchSuggestions(query);
  const hasSuggestions = hasAnySuggestions(suggestions);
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
          if (!controller.signal.aborted) setSuggestions(EMPTY_SUGGEST_RESPONSE);
          return;
        }
        const json = (await res.json()) as { ok?: boolean; data?: unknown };
        if (!controller.signal.aborted && json?.ok) {
          setSuggestions(normalizeSuggestPayload(json.data));
          setActiveIndex(-1);
        }
      } catch {
        if (!controller.signal.aborted) setSuggestions(EMPTY_SUGGEST_RESPONSE);
      } finally {
        if (!controller.signal.aborted) setSuggestLoading(false);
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
    setSuggestOpen(false);
    setMobileOpen(false);
    router.push(target ? `/search?q=${encodeURIComponent(target)}` : '/search');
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

  function handleSearchBoxBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) closeSuggest();
  }

  function isNavActive(href: string) {
    return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
  }

  const cartLabel = pluralize(totalItems, 'item');

  return (
    <>
      <div className="bg-pine text-paper/80">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
          <Marquee
            durationSeconds={38}
            className="py-2.5 text-[11px] font-medium sm:text-xs"
            items={RIBBON.map((line) => line)}
            separator={<Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />}
            copyClassName="px-1.5"
          />
        </div>
      </div>

      <header
        className={`sticky top-0 z-40 border-b border-line bg-paper transition-[box-shadow] duration-300 ${
          scrolled ? 'shadow-[0_20px_40px_-34px_rgb(23_20_15/0.55)]' : ''
        }`}
      >
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
          <div
            className={`flex items-center gap-3 transition-[height] duration-300 ${
              scrolled ? 'h-[68px]' : 'h-[80px] lg:h-[88px]'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="btn-motion inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink hover:border-ink lg:hidden"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-5 w-5" aria-hidden />
            </button>

            <Wordmark className="shrink-0" />

            <div
              ref={searchBoxRef}
              className="relative mx-auto hidden min-w-0 max-w-[640px] flex-1 md:block"
              onBlur={handleSearchBoxBlur}
            >
              <form
                onSubmit={submitSearch}
                className="flex h-12 items-center rounded-full border border-line bg-mist pr-1.5 pl-4 transition-[border-color,background-color,box-shadow] duration-300 focus-within:border-ink focus-within:bg-paper focus-within:shadow-lift"
              >
                <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
                <input
                  ref={desktopInputRef}
                  type="search"
                  role="combobox"
                  aria-expanded={showSuggestPopover}
                  aria-controls={showSuggestPopover && hasSuggestions ? `${desktopScope}-listbox` : undefined}
                  aria-autocomplete="list"
                  aria-activedescendant={activeOption ? buildOptionId(desktopScope, activeOption.id) : undefined}
                  value={query}
                  onFocus={() => {
                    setSuggestField('desktop');
                    if (shouldFetchSuggestions(query)) setSuggestOpen(true);
                  }}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSuggestOpen(true);
                    setActiveIndex(-1);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search products, stores and brands…"
                  className="header-search-input h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-ink outline-none placeholder:text-muted"
                  aria-label="Search the marketplace"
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
                    className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <button
                  type="submit"
                  className="btn-motion inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:bg-ember"
                >
                  <Search className="h-4 w-4 lg:hidden" aria-hidden />
                  <span className="hidden lg:inline">Search</span>
                  <span className="sr-only lg:hidden">Search</span>
                </button>
              </form>

              <AnimatePresence>
                {showSuggestPopover && suggestField === 'desktop' && (
                  <SearchSuggestPanel
                    idScope={desktopScope}
                    suggestions={suggestions}
                    loading={suggestLoading}
                    cleanQuery={cleanQuery}
                    statusMessage={statusMessage}
                    activeOptionId={activeOption ? buildOptionId(desktopScope, activeOption.id) : null}
                    onOptionNavigate={() => setSuggestOpen(false)}
                  />
                )}
              </AnimatePresence>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <NotificationBell />

              <Link
                href="/wishlist"
                className="btn-motion hidden h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-mist sm:inline-flex"
                aria-label="Wishlist"
              >
                <Heart className="h-[19px] w-[19px]" aria-hidden />
              </Link>

              <Link
                href="/cart"
                className="btn-motion relative inline-flex h-10 items-center gap-2 rounded-full px-2.5 text-sm font-medium text-ink hover:bg-mist"
                aria-label={`Cart, ${cartLabel}`}
              >
                <ShoppingBag className="h-[19px] w-[19px]" aria-hidden />
                <span className="hidden lg:inline">Cart</span>
                {totalItems > 0 && (
                  <span
                    key={totalItems}
                    className="pop-in flex h-5 min-w-5 items-center justify-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white tabular-nums"
                  >
                    {totalItems > 99 ? '99+' : totalItems}
                  </span>
                )}
              </Link>

              {user ? (
                <div className="ml-0.5 flex items-center gap-1">
                  {profile?.role === 'super_admin' && (
                    <Link
                      href="/admin"
                      className="btn-motion hidden items-center rounded-full bg-ember-soft px-3 py-1.5 text-xs font-semibold text-ember-strong hover:bg-ember hover:text-white sm:inline-flex"
                    >
                      Admin
                    </Link>
                  )}
                  <Link
                    href="/orders"
                    className="btn-motion hidden rounded-full px-3 py-2 text-sm font-medium text-ink hover:bg-mist xl:block"
                  >
                    Orders
                  </Link>
                  <Link
                    href="/account"
                    className="btn-motion hidden rounded-full px-3 py-2 text-sm font-medium text-ink hover:bg-mist sm:block"
                  >
                    {profile?.fullName?.split(' ')[0] ?? 'Account'}
                  </Link>
                  {shouldShowSellerStudioNav(profile) ? (
                    <Link
                      href="/seller"
                      className="btn-motion hidden items-center rounded-full border border-ink px-3.5 py-1.5 text-[13px] font-semibold text-ink hover:bg-ink hover:text-paper sm:inline-flex"
                    >
                      Seller Studio
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="btn-motion hidden rounded-full px-3 py-2 text-sm font-medium text-muted hover:bg-mist hover:text-ink lg:block"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="ml-0.5 flex items-center gap-1.5">
                  <Link
                    href="/login"
                    className="btn-motion hidden rounded-full px-3 py-2 text-sm font-semibold text-ink hover:bg-mist sm:inline-flex"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="btn-motion hidden h-10 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-ember sm:inline-flex"
                  >
                    Sign up
                  </Link>
                </div>
              )}
            </div>
          </div>

          <nav className="hidden h-12 items-center gap-1 lg:flex" aria-label="Main">
            {NAV_LINKS.map((link) => {
              const active = isNavActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-ink font-semibold text-paper'
                      : 'font-medium text-ink/75 hover:bg-mist hover:text-ink'
                  }`}
                >
                  {'isApp' in link && link.isApp ? <Smartphone className="h-3.5 w-3.5" aria-hidden /> : null}
                  {link.label}
                </Link>
              );
            })}
            <span className="mx-2 h-4 w-px bg-line" aria-hidden />
            {SHORTCUTS.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                className="inline-flex items-center rounded-full px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-mist hover:text-ink"
              >
                {s.label}
              </Link>
            ))}
            <Link
              href="/sell"
              className="btn-motion group ml-auto inline-flex items-center gap-1.5 rounded-full bg-ember px-4 py-2 text-sm font-semibold text-white hover:bg-ember-strong"
            >
              Open your own shop
              <ArrowUpRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden
              />
            </Link>
          </nav>
        </div>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.button
              key="menu-scrim"
              type="button"
              aria-label="Close navigation"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-50 bg-ink/50 lg:hidden"
            />
            <motion.div
              key="menu-panel"
              initial={prefersReducedMotion ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 36, mass: 0.9 }}
              className="fixed inset-y-0 right-0 z-50 flex w-[min(430px,94vw)] flex-col overflow-y-auto bg-paper px-6 pt-5 pb-8 shadow-float lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Site navigation"
            >
              <div className="flex items-center justify-between">
                <Wordmark />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="btn-motion flex h-10 w-10 items-center justify-center rounded-full border border-line text-ink hover:border-ink"
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>

              <form onSubmit={submitSearch} className="mt-6 md:hidden">
                <div ref={mobileSearchBoxRef} className="relative" onBlur={handleSearchBoxBlur}>
                  <div className="flex h-12 items-center rounded-full border border-line bg-mist pr-1.5 pl-4 focus-within:border-ink focus-within:bg-paper">
                    <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
                    <input
                      ref={mobileInputRef}
                      type="search"
                      role="combobox"
                      aria-expanded={showSuggestPopover}
                      aria-controls={showSuggestPopover && hasSuggestions ? `${mobileScope}-listbox` : undefined}
                      aria-autocomplete="list"
                      aria-activedescendant={activeOption ? buildOptionId(mobileScope, activeOption.id) : undefined}
                      value={query}
                      onFocus={() => {
                        setSuggestField('mobile');
                        if (shouldFetchSuggestions(query)) setSuggestOpen(true);
                      }}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setSuggestOpen(true);
                        setActiveIndex(-1);
                      }}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Search products, stores and brands…"
                      className="header-search-input h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted"
                      aria-label="Mobile search"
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
                        className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                    <button
                      type="submit"
                      className="btn-motion inline-flex h-9 shrink-0 items-center rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:bg-ember"
                    >
                      Search
                    </button>
                  </div>
                  <AnimatePresence>
                    {showSuggestPopover && suggestField === 'mobile' && (
                      <SearchSuggestPanel
                        idScope={mobileScope}
                        suggestions={suggestions}
                        loading={suggestLoading}
                        cleanQuery={cleanQuery}
                        statusMessage={statusMessage}
                        activeOptionId={activeOption ? buildOptionId(mobileScope, activeOption.id) : null}
                        onOptionNavigate={() => setSuggestOpen(false)}
                      />
                    )}
                  </AnimatePresence>
                </div>
              </form>

              <motion.nav
                variants={prefersReducedMotion ? undefined : drawerList}
                initial={prefersReducedMotion ? false : 'hidden'}
                animate={prefersReducedMotion ? undefined : 'show'}
                className="mt-7 flex-1"
                aria-label="Mobile main"
              >
                {NAV_LINKS.map((link, i) => {
                  const active = isNavActive(link.href);
                  return (
                    <motion.div key={link.href} variants={prefersReducedMotion ? undefined : drawerItem}>
                      <Link
                        href={link.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMobileOpen(false)}
                        className="group flex items-center justify-between border-b border-line py-4"
                      >
                        <span className="flex items-baseline gap-3">
                          <span className="text-xs text-muted tabular-nums">0{i + 1}</span>
                          <span
                            className={`font-display text-[30px] leading-none font-semibold tracking-[-0.02em] ${
                              active ? 'text-ember' : 'text-ink'
                            }`}
                          >
                            {link.label}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="h-5 w-5 text-muted transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
                          aria-hidden
                        />
                      </Link>
                    </motion.div>
                  );
                })}
              </motion.nav>

              <div className="mt-6 rounded-[24px] bg-mist p-4">
                <div className="flex flex-wrap gap-2">
                  {user ? (
                    <>
                      <Link
                        href="/orders"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-ink"
                      >
                        Orders
                      </Link>
                      <Link
                        href="/wishlist"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-ink"
                      >
                        Wishlist
                      </Link>
                      <Link
                        href="/account"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-ink"
                      >
                        Account
                      </Link>
                      {shouldShowSellerStudioNav(profile) ? (
                        <Link
                          href="/seller"
                          onClick={() => setMobileOpen(false)}
                          className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-ember"
                        >
                          Seller Studio
                        </Link>
                      ) : (
                        <Link
                          href="/sell"
                          onClick={() => setMobileOpen(false)}
                          className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-ember"
                        >
                          Sell on EasyShop
                        </Link>
                      )}
                      {profile?.role === 'super_admin' && (
                        <Link
                          href="/admin"
                          onClick={() => setMobileOpen(false)}
                          className="rounded-full bg-ember-soft px-4 py-2 text-sm font-semibold text-ember-strong"
                        >
                          Admin
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          void signOut();
                        }}
                        className="rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-ink"
                      >
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/sell"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full bg-ember px-4 py-2 text-sm font-semibold text-white"
                      >
                        Sell on EasyShop
                      </Link>
                      <Link
                        href="/login"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-ink"
                      >
                        Sign in
                      </Link>
                      <Link
                        href="/register"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-ember"
                      >
                        Create account
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
