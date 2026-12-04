import type { Metadata } from 'next';
import { AppProviders } from '@/components/providers/AppProviders';
import './globals.css';

export const metadata: Metadata = {
  title: 'EasyShop AI — Hybrid Marketplace & AI Storefront Studio',
  description:
    'Shop curated stores, chat with intelligent Store AI, or launch an agency-grade storefront in minutes.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-stone-50 text-stone-950 antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
