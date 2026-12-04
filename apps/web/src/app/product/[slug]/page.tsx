import { ProductPageClient } from './client';

/**
 * Static-export wrapper. Cloudflare Pages _redirects maps /product/* to
 * /product/index.html (the single placeholder export below); the client
 * component then reads the real slug from window.location.pathname.
 */

export function generateStaticParams() {
  return [{ slug: 'index' }];
}

export default function ProductPage() {
  return <ProductPageClient />;
}
