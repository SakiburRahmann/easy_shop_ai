import type { Metadata } from 'next';
import { AppProviders } from '@/components/providers/AppProviders';
import { MarketplaceShell } from '@/components/marketplace-shell';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'EasyShop AI — Hybrid Marketplace & Storefront Studio',
    template: '%s | EasyShop AI',
  },
  description:
    'Discover products and independent stores, compare items, chat with store AIs, and launch your own agency-grade storefront in minutes.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AppProviders>
          <MarketplaceShell>{children}</MarketplaceShell>
        </AppProviders>
      </body>
    </html>
  );
}
