import type { Metadata } from 'next';
import { PageHeader } from '@/features/commerce/components/primitives';
import SearchClient from './client';

export const metadata: Metadata = {
  title: 'Search products & stores',
  description:
    'Search the EasyShop AI marketplace by category, price, rating, store and more. Find what you need, fast.',
  alternates: { canonical: '/search' },
};

/**
 * The H1 stays in the static shell (outside the useSearchParams Suspense
 * boundary) so it paints with the first byte. SearchClient swaps the text for
 * "Results for “q”" after mount when a query is present.
 */
export default function SearchPage() {
  return (
    <div className="py-5 sm:py-6">
      <PageHeader
        id="search-heading"
        eyebrow="Marketplace catalog"
        title="Search the marketplace"
        description="Every filter runs on the server against live stock. Combine category, price, rating and product type to narrow the catalog."
      />
      <SearchClient />
    </div>
  );
}
