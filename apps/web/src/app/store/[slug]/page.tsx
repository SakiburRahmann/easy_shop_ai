import { StorePageClient } from './client';

/**
 * Static-export wrapper. Cloudflare Pages _redirects maps /store/* to
 * /store/index.html; the client component reads the real slug from the URL.
 */

export function generateStaticParams() {
  return [{ slug: 'index' }];
}

export default function StorePage() {
  return <StorePageClient />;
}
