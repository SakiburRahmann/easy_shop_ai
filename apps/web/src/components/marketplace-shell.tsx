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
      <SiteHeader />
      <main className="mx-auto min-h-[70vh] max-w-7xl px-4 pb-16 sm:px-6">{children}</main>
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
    <footer className="border-t border-zinc-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-8 sm:px-6">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink text-sm font-black text-white">
                ES
              </span>
              <span>
                EasyShop<span className="text-accent">AI</span>
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-500">
              A multi-store marketplace for independent brands — physical goods, digital downloads
              and bookable services, with AI-guided merchandising.
            </p>
            <Link
              href="/app"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-strong"
            >
              Get the Android app
            </Link>
          </div>
          {columns.map((col) => (
            <nav key={col.heading} aria-label={`Footer — ${col.heading}`}>
              <h3 className="text-xs font-semibold tracking-[0.12em] text-zinc-900 uppercase">
                {col.heading}
              </h3>
              <ul className="mt-3 space-y-2">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-zinc-500 hover:text-accent">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-zinc-200 pt-6 pb-24 sm:flex-row sm:items-center sm:pb-6 sm:pr-44">
          <p className="text-xs text-zinc-500">
            © {year} EasyShop AI — marketplace, storefronts &amp; agentic AI.
          </p>
          <p className="text-xs text-zinc-400">
            Built for sellers. Powered by store AIs that actually answer.
          </p>
        </div>
      </div>
    </footer>
  );
}
