import type { Metadata } from 'next';
import SearchClient from './client';

export const metadata: Metadata = {
  title: 'Search products & stores',
  description:
    'Search the EasyShop AI marketplace with multi-facet filters — category, price, rating, store, and more. Find exactly what you need, fast.',
  alternates: { canonical: '/search' },
};

export default function SearchPage() {
  return <SearchClient />;
}
