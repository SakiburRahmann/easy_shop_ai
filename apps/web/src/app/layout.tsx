import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Poppins, Playfair_Display } from 'next/font/google';
import { AppProviders } from '@/components/providers/AppProviders';
import { MarketplaceShell } from '@/components/marketplace-shell';
import ConsentBannerMount from '@/components/consent/ConsentBannerMount';
import { API_ORIGIN, SITE_ORIGIN, SUPABASE_ORIGIN } from '@/lib/site-config';
import './globals.css';

// Storefront type system (owner 12-09 reference pack: Shopify storefront +
// Theme Store screenshots + the uploaded Clothing_Store_website.zip, which
// sets Poppins for UI/body and a serif display face for editorial headings).
// CSS variable names are kept from the previous Ink & Teal pass so the token
// layer in globals.css keeps working without a coordinated rename.
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-public-sans',
  display: 'swap',
});
const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-source-serif-4',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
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

export const viewport: Viewport = {
  themeColor: '#18181b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${playfair.variable}`}>
      <head>
        {/* Warm up the cross-origin connections the app makes on first paint. */}
        <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />
        <link rel="preconnect" href={API_ORIGIN} crossOrigin="anonymous" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        {/* Motion gate (globals.css): JS is available, so CSS may set pre-reveal
            hidden states for .reveal / [data-hero] elements. Set BEFORE first
            paint to avoid a flash of visible-then-hidden. No-JS visitors and
            failed hydrations never get the class → content always visible
            (reveals must never gate content). */}
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js-motion');" }}
        />
      </head>
      <body className="min-h-screen antialiased">
        <AppProviders>
          <MarketplaceShell>{children}</MarketplaceShell>
        </AppProviders>
        {/* Cookie/analytics consent banner (owner 09:28Z residual): lazy
            client-only chunk, undecided visitors only; sits z-30 below the
            chat FAB (z-50) and contact float (z-40) so floats stay reachable. */}
        <ConsentBannerMount />
        {/* PWA service worker: conservative same-origin static-asset cache
            only (see public/sw.js) — never HTML or API responses. The
            readyState check handles hydration running after the load event. */}
        <Script
          id="sw-register"
          strategy="afterInteractive"
        >{`if ('serviceWorker' in navigator) { var reg = function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); }; if (document.readyState === 'complete') { reg(); } else { window.addEventListener('load', reg); } }`}</Script>
      </body>
    </html>
  );
}
