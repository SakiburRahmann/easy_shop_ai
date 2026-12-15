import type { MetadataRoute } from 'next';

// Required by static export (output: 'export') for metadata routes.
export const dynamic = 'force-static';

/**
 * PWA web app manifest (served as /manifest.webmanifest at build time).
 * Icon paths are root-relative so the manifest works on any custom domain
 * without code changes. Colors follow the Storefront Classic design system
 * (DESIGN.md): ink #18181b shell, accent #717fe0.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'EasyShop AI — Hybrid Marketplace & Storefront Studio',
    short_name: 'EasyShop',
    description:
      'Discover products and independent stores, compare items, chat with store AIs, and launch your own agency-grade storefront in minutes.',
    id: '/',
    scope: '/',
    start_url: '/',
    display: 'standalone',
    background_color: '#18181b',
    theme_color: '#18181b',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
