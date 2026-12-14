import type { Metadata } from 'next';
import { PageHeader } from '@/features/commerce/components/primitives';
import SearchClient from './client';

export const metadata: Metadata = {
  title: 'Search products & stores',
  description:
    'Search the EasyShop AI marketplace with multi-facet filters — category, price, rating, store, and more. Find exactly what you need, fast.',
  alternates: { canonical: '/search' },
};

/**
 * The H1 is rendered HERE, deliberately OUTSIDE the client subtree.
 *
 * `useSearchParams()` inside SearchClient suspends the whole subtree during
 * the static prerender, so before this change the exported HTML shipped only
 * skeletons and the H1 (the LCP element) did not paint until hydration
 * finished — measured LCP 2940ms under 4x CPU + Fast-3G throttling. Hosting
 * the H1 in the static shell paints it with the first byte (~1.4s under the
 * same throttle); SearchClient swaps its text for `Results for “q”` after
 * mount when the visitor arrived with a query (see client.tsx effect).
 *
 * Header shape mirrors the shared PageHeader primitive (eyebrow + display
 * serif h1 + supporting line) so the catalog opens like every other commerce
 * page — the reference-pack editorial pattern (12-09 pack, phase 2 of the
 * owner-directed redesign).
 */
export default function SearchPage() {
  return (
    <div className="py-6">
      <PageHeader
        id="search-heading"
        eyebrow="Marketplace catalog"
        title="Search the marketplace"
        description="Every filter runs server-side against live inventory — combine category, price, rating, and fulfillment to narrow the catalog."
      />
      <SearchClient />
    </div>
  );
}
