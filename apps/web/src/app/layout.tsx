import { SiteHeader } from '@/components/site-header';
import { AppProviders } from '@/components/providers/AppProviders';
import { PlatformAiWidget } from '@/components/platform-ai-widget';
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'EasyShop AI — Hybrid Marketplace',
    template: '%s | EasyShop AI',
  },
  description:
    'Discover products and stores, chat with store AIs, and launch your own agency-grade storefront in minutes.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AppProviders>
          <SiteHeader />
          <main className="mx-auto min-h-[70vh] max-w-7xl px-4 pb-16 sm:px-6">{children}</main>
          <SiteFooter />
          <PlatformAiWidget />
        </AppProviders>
      </body>
    </html>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
        <p className="text-sm text-zinc-500">
          © {new Date().getFullYear()} EasyShop AI — marketplace, storefronts & agentic AI.
        </p>
        <nav className="flex gap-4 text-sm text-zinc-500">
          <a href="/stores" className="hover:text-zinc-900">
            All Stores
          </a>
          <a href="/search" className="hover:text-zinc-900">
            Search
          </a>
          <a href="/compare" className="hover:text-zinc-900">
            Compare
          </a>
          <a href="/admin" className="hover:text-zinc-900">
            Admin
          </a>
        </nav>
      </div>
    </footer>
  );
}
