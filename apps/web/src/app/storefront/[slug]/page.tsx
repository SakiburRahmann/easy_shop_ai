import { StorefrontClient } from './client';

/**
 * Static-export wrapper. Cloudflare Pages _redirects maps /store/* paths; add
 * /storefront/* to _redirects for the storefront SPA route (see Lane 3 note in
 * HANDOFF_LOG). Client component reads the real slug from the URL.
 */

export function generateStaticParams() {
  return [{ slug: 'index' }];
}

export default function StorefrontPage() {
  return <StorefrontClient />;
}
