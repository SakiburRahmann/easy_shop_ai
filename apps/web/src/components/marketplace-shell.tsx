'use client';

import type { ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { CompareTray } from '@/components/compare-tray';

/**
 * Interactive-only widget: nothing from it paints until the user opens the AI
 * drawer, so its code is fetched after hydration instead of riding in every
 * marketplace route's First Load bundle (perf diet — /search & co.).
 */
const PlatformAiWidget = dynamic(
  () => import('@/components/platform-ai-widget').then((m) => ({ default: m.PlatformAiWidget })),
  { ssr: false },
);

export function MarketplaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  // Full-bleed: seller studio + AST storefronts. NOTE: this must match '/store'
  // or '/store/...' but NOT '/stores' (the marketplace Stores Directory needs
  // the marketplace chrome — the startsWith('/store') check used to swallow it,
  // leaving /stores with no header/footer/Platform AI in production).
  const isStorefront = pathname === '/store' || pathname.startsWith('/store/');
  const isSeller = pathname.startsWith('/seller');

  if (isStorefront || isSeller) {
    return <>{children}</>;
  }

  return (
    <>
      {/* WCAG 2.4.1 Bypass Blocks (A): first tabbable element on every
      marketplace route so keyboard users can jump straight past the full
      header/nav. Invisible until focused (sr-only + focus:not-sr-only is the
      canonical Tailwind skip-link pattern); z-[60] sits above the sticky
      header (z-40) and its dropdown (z-50). Target is the <main> below. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-[70vh] max-w-7xl px-4 pb-24 outline-none sm:px-6"
      >
        {children}
      </main>
      <SiteFooter />
      <PlatformAiWidget />
      <CompareTray />
    </>
  );
}

function SiteFooter() {
  const year = new Date().getFullYear();
  const columns: { heading: string; links: { href: string; label: string }[] }[] = [
    {
      heading: 'Shop',
      links: [
        { href: '/', label: 'Marketplace' },
        { href: '/search', label: 'Search products' },
        { href: '/stores', label: 'All stores' },
        { href: '/compare', label: 'Compare products' },
      ],
    },
    {
      heading: 'Sell',
      links: [
        { href: '/sell', label: 'Become a seller' },
        { href: '/themes', label: 'Storefront themes' },
        { href: '/seller', label: 'Seller Studio' },
        { href: '/seller/editor', label: 'Storefront editor' },
      ],
    },
    {
      heading: 'Account',
      links: [
        { href: '/orders', label: 'Orders' },
        { href: '/cart', label: 'Cart' },
        { href: '/wishlist', label: 'Wishlist' },
        { href: '/account', label: 'Account settings' },
      ],
    },
  ];
  return (
    <footer className="bg-ink text-zinc-300">
      {/* Announcement strip (reference template's top bar, mirrored in the
          footer for the storefront feel). Honest copy only. */}
      <div className="border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-2.5 text-center text-xs font-medium tracking-wide text-zinc-400 sm:px-6">
          Free shipping for standard orders over $100 · Independent brands · AI-guided merchandising
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-8 sm:px-6">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-black text-white">
                ES
              </span>
              <span>
                EasyShop<span className="text-accent">AI</span>
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-400">
              A multi-store marketplace for independent brands — physical goods, digital downloads
              and bookable services, with AI-guided merchandising.
            </p>
            <Link
              href="/app"
              className="link-underline mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-strong"
            >
              Get the Android app
            </Link>
          </div>
          {columns.map((col) => (
            <nav key={col.heading} aria-label={`Footer — ${col.heading}`}>
              {/* h2 not h3: on h1-only routes (search/stores/compare/auth) an
              h3 here skipped a heading level (h1→h3, axe heading-order).
              Same classes → zero visual change. */}
              <h2 className="text-xs font-semibold tracking-[0.12em] text-white uppercase">
                {col.heading}
              </h2>
              <ul className="mt-3 space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="link-underline inline-block text-sm text-zinc-400 transition hover:text-accent"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 pb-24 sm:flex-row sm:items-center sm:pb-6 sm:pr-44">
          <p className="text-xs text-zinc-500">
            © {year} EasyShop AI — marketplace, storefronts &amp; agentic AI.
          </p>
          <p className="text-xs text-zinc-500">
            Built for sellers. Powered by store AIs that actually answer.
          </p>
        </div>
      </div>
    </footer>
  );
}
