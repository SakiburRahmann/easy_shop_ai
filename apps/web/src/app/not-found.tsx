import type { Metadata } from 'next';
import Link from 'next/link';
import { Asterisk } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Page not found',
};

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-24 text-center">
      <p className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-4 py-1.5 text-xs font-semibold text-muted">
        <Asterisk className="h-3.5 w-3.5 text-ember" aria-hidden />
        404
      </p>
      <h1 className="mt-5 font-display text-[44px] leading-[0.98] font-semibold tracking-[-0.03em] text-ink sm:text-[60px]">
        This page has <em className="font-normal text-ember italic">wandered off.</em>
      </h1>
      <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted">
        The page or storefront you are looking for does not exist or may have moved.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="btn-motion inline-flex h-12 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper hover:bg-ember"
        >
          Back to Marketplace
        </Link>
        <Link
          href="/search"
          className="btn-motion inline-flex h-12 items-center rounded-full border border-line-strong bg-paper px-6 text-sm font-semibold text-ink hover:border-ink"
        >
          Search products
        </Link>
        <Link
          href="/stores"
          className="btn-motion inline-flex h-12 items-center rounded-full border border-line-strong bg-paper px-6 text-sm font-semibold text-ink hover:border-ink"
        >
          Browse stores
        </Link>
      </div>
    </main>
  );
}
