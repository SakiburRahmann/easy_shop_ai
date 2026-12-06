'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { PlatformAiWidget } from '@/components/platform-ai-widget';
import { CompareTray } from '@/components/compare-tray';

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
  return (
    <footer className="border-t border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 pt-8 pb-24 sm:flex-row sm:px-6 sm:pb-10 sm:pr-44">
        <p className="text-sm text-zinc-500">
          © {new Date().getFullYear()} EasyShop AI — marketplace, storefronts &amp; agentic AI.
        </p>
        <nav className="flex flex-wrap gap-4 text-sm text-zinc-500" aria-label="Footer">
          <Link href="/stores" className="hover:text-zinc-900">
            All Stores
          </Link>
          <Link href="/search" className="hover:text-zinc-900">
            Search
          </Link>
          <Link href="/compare" className="hover:text-zinc-900">
            Compare
          </Link>
          <Link href="/orders" className="hover:text-zinc-900">
            Orders
          </Link>
          <Link href="/seller" className="hover:text-zinc-900">
            Seller Studio
          </Link>
          <Link href="/admin" className="hover:text-zinc-900">
            Admin
          </Link>
        </nav>
      </div>
    </footer>
  );
}
