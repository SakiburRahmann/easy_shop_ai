'use client';

import type { ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Asterisk } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { CompareTray } from '@/components/compare-tray';
import { Wordmark } from '@/components/wordmark';
import { Marquee } from '@/components/motion/marquee';

/**
 * Interactive-only widget: fetched after hydration so it never rides in every
 * marketplace route's first-load bundle.
 */
const PlatformAiWidget = dynamic(
  () => import('@/components/platform-ai-widget').then((m) => ({ default: m.PlatformAiWidget })),
  { ssr: false },
);

export function MarketplaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isStorefront = pathname === '/store' || pathname.startsWith('/store/');
  const isSeller = pathname.startsWith('/seller');

  if (isStorefront || isSeller) {
    return <>{children}</>;
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-paper"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-[70vh] w-full max-w-[1400px] px-4 pb-24 outline-none sm:px-6 lg:px-8"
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
        { href: '/search', label: 'All products' },
        { href: '/search?sort=newest', label: 'New arrivals' },
        { href: '/stores', label: 'Stores' },
        { href: '/compare', label: 'Compare products' },
      ],
    },
    {
      heading: 'Sell',
      links: [
        { href: '/sell', label: 'Open a store' },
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
    <footer className="bg-pine text-paper/75">
      <div className="border-b border-white/10 py-5">
        <Marquee
          durationSeconds={46}
          items={['Shop independent', 'Keep it local', 'Open your own shop', 'Built for makers']}
          separator={<Asterisk className="h-5 w-5 text-ember" aria-hidden />}
          copyClassName="font-display text-[30px] leading-none font-medium italic tracking-[-0.02em] text-paper/90 sm:text-[40px]"
        />
      </div>

      <div className="mx-auto max-w-[1400px] px-4 pt-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-10 pb-14 lg:grid-cols-12">
          <div className="col-span-2 lg:col-span-5">
            <Wordmark tone="light" />
            <p className="mt-6 max-w-sm font-display text-[34px] leading-[1.04] font-semibold tracking-[-0.025em] text-paper sm:text-[44px]">
              A better place for independent shops to be{' '}
              <em className="font-normal text-butter">found.</em>
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/sell"
                className="btn-motion group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ember px-6 text-sm font-semibold text-white hover:bg-ember-strong"
              >
                Open a store
                <ArrowUpRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden
                />
              </Link>
              <Link
                href="/app"
                className="btn-motion inline-flex h-12 items-center justify-center rounded-full border border-white/25 px-6 text-sm font-semibold text-paper hover:border-paper"
              >
                Get the app
              </Link>
            </div>
          </div>

          <div className="col-span-2 grid grid-cols-2 gap-8 pt-2 sm:grid-cols-3 lg:col-span-7 lg:pt-1">
            {columns.map((col) => (
              <nav key={col.heading} aria-label={`Footer: ${col.heading}`}>
                <h2 className="text-xs font-semibold text-paper/45">{col.heading}</h2>
                <ul className="mt-4 space-y-3">
                  {col.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="link-underline text-[15px] text-paper/85 hover:text-paper"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] overflow-hidden px-4 sm:px-6 lg:px-8" aria-hidden>
        <p className="translate-y-[0.14em] font-display text-[19.5vw] leading-[0.72] font-semibold tracking-[-0.05em] text-paper/[0.07] select-none">
          easyshop
        </p>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-2 px-4 py-6 pb-24 text-xs text-paper/45 sm:flex-row sm:items-center sm:px-6 sm:pr-44 sm:pb-6 lg:px-8">
          <p>© {year} EasyShop AI</p>
          <p>Physical goods, digital downloads and bookable services from independent stores.</p>
        </div>
      </div>
    </footer>
  );
}
