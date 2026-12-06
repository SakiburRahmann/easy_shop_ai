import type { Metadata } from 'next';
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppProviders } from '@/components/providers/AppProviders';
import { MarketplaceShell } from '@/components/marketplace-shell';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://easyshopai.pages.dev'),
  title: {
    default: 'EasyShop AI — Hybrid Marketplace & Storefront Studio',
    template: '%s | EasyShop AI',
  },
  description:
    'Discover products and independent stores, compare items, chat with store AIs, and launch your own agency-grade storefront in minutes.',
  applicationName: 'EasyShop AI',
  keywords: [
    'marketplace',
    'online shopping',
    'AI storefront',
    'independent stores',
    'product comparison',
  ],
  openGraph: {
    type: 'website',
    siteName: 'EasyShop AI',
    url: '/',
    title: 'EasyShop AI — Hybrid Marketplace & Storefront Studio',
    description:
      'Discover products and independent stores, compare items, chat with store AIs, and launch your own agency-grade storefront in minutes.',
    images: [{ url: '/images/marketplace-hero.jpg', width: 1400, height: 800, alt: 'EasyShop AI marketplace' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'EasyShop AI — Hybrid Marketplace & Storefront Studio',
    description: 'Shop the marketplace, compare products, chat with stores, and build your own storefront.',
    images: ['/images/marketplace-hero.jpg'],
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${fraunces.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {/* Warm up the cross-origin connections the app makes on first paint. */}
        <link rel="preconnect" href="https://svalsqonflrvtmvrnafa.supabase.co" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://easyshop-api.easyshop-api.workers.dev" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
      </head>
      <body className="min-h-screen bg-[var(--background)] font-sans text-[var(--foreground)] antialiased">
        <AppProviders>
          <MarketplaceShell>{children}</MarketplaceShell>
        </AppProviders>
      </body>
    </html>
  );
}
