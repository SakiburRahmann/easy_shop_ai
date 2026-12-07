import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found',
};

export default function NotFound() {
  return (
    <main className="rise-in mx-auto max-w-xl px-6 py-24 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-zinc-900">Page not found</h1>
      <p className="mt-2 text-sm text-zinc-600">
        The page or storefront you are looking for does not exist or may have moved.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="btn-motion inline-flex items-center rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
        >
          Back to Marketplace
        </Link>
        <Link
          href="/search"
          className="btn-motion inline-flex items-center rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
        >
          Search products
        </Link>
        <Link
          href="/stores"
          className="btn-motion inline-flex items-center rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
        >
          Browse stores
        </Link>
      </div>
    </main>
  );
}
