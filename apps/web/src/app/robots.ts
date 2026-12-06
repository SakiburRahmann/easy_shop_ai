import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/lib/site-config';

// Required by static export (output: 'export') for metadata routes.
export const dynamic = 'force-static';

/**
 * Build-time robots.txt (replaces the hand-written public/robots.txt).
 * Sitemap URL follows NEXT_PUBLIC_APP_URL via lib/site-config, so a custom
 * domain points crawlers at the right file automatically.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/cart',
          '/checkout',
          '/orders',
          '/order',
          '/wishlist',
          '/account',
          '/admin',
          '/seller',
          '/login',
          '/register',
        ],
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
