import type { Metadata } from 'next';
import { ProductPageClient } from './client';

/**
 * Static-export wrapper. Cloudflare Pages _redirects maps /product/* to
 * /product/index.html (the single placeholder export below); the client
 * component then reads the real slug from window.location.pathname.
 *
 * Once product data loads, the client component syncs document.title, the
 * meta description, the per-product canonical URL, and schema.org/Product
 * JSON-LD via `useSeoHead` (apps/web/src/lib/seo-head.ts); the metadata
 * below is the crawlable default.
 */

export function generateStaticParams() {
  return [{ slug: 'index' }];
}

export const metadata: Metadata = {
  title: 'Product details',
  description:
    'Product details on EasyShop AI — variants, wholesale tiers, reviews, Q&A, and the store behind it. Compare, ask questions, and buy with confidence.',
  alternates: { canonical: '/product' },
};

export default function ProductPage() {
  return <ProductPageClient />;
}
