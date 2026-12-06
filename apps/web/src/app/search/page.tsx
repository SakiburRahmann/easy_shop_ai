import type { Metadata } from 'next';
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
 */
export default function SearchPage() {
  return (
    <div className="py-6">
      <h1
        id="search-heading"
        className="font-display text-[26px] font-semibold leading-tight text-zinc-900"
      >
        Search the marketplace
      </h1>
      <SearchClient />
    </div>
  );
}
