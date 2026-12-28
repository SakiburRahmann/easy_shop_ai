import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Fraunces, Space_Grotesk } from 'next/font/google';
import { AppProviders } from '@/components/providers/AppProviders';
import { MarketplaceShell } from '@/components/marketplace-shell';
import ConsentBannerMount from '@/components/consent/ConsentBannerMount';
import { API_ORIGIN, SITE_ORIGIN, SUPABASE_ORIGIN } from '@/lib/site-config';
import './globals.css';

// Atelier type system: Fraunces carries campaign and page headlines,
// Space Grotesk carries the interface.
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});
const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-fraunces',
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
    default: 'EasyShop AI — Every good shop, one address',
    template: '%s | EasyShop AI',
  },
  description:
    'Shop physical goods, digital downloads, and bookable services from independent stores. Open your own shop with a visual storefront editor and an AI assistant that answers buyers.',
  applicationName: 'EasyShop AI',
  keywords: [
    'marketplace',
    'online shopping',
    'independent stores',
    'storefront builder',
    'online store',
  ],
  openGraph: {
    type: 'website',
    siteName: 'EasyShop AI',
    url: '/',
    title: 'EasyShop AI — Every good shop, one address',
    description:
      'Shop physical goods, digital downloads, and bookable services from independent stores. Open your own shop with a visual storefront editor.',
    images: [{ url: '/images/marketplace-hero.jpg', width: 1400, height: 800, alt: 'EasyShop AI marketplace' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'EasyShop AI — Every good shop, one address',
    description: 'Shop independent stores, or open your own with a visual editor and a store AI.',
    images: ['/images/marketplace-hero.jpg'],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#17140f',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${fraunces.variable}`}>
      <head>
        {/* Warm up the cross-origin connections the app makes on first paint. */}
        <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />
        <link rel="preconnect" href={API_ORIGIN} crossOrigin="anonymous" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        {/* Motion gate: reveal styles only apply when JS is available. */}
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js-motion');" }}
        />
      </head>
      <body className="min-h-screen bg-mist text-ink antialiased">
        <AppProviders>
          <MarketplaceShell>{children}</MarketplaceShell>
        </AppProviders>
        <ConsentBannerMount />
        <Script id="sw-register" strategy="afterInteractive">
          {`if ('serviceWorker' in navigator) { var reg = function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); }; if (document.readyState === 'complete') { reg(); } else { window.addEventListener('load', reg); } }`}
        </Script>
      </body>
    </html>
  );
}
