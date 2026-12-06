import type { Metadata } from 'next';
import CompareClient from './client';

export const metadata: Metadata = {
  title: 'Compare products side by side',
  description:
    'Compare up to 4 products side by side — price, variants, wholesale tiers, ratings, and store info — and pick the best option with confidence.',
  alternates: { canonical: '/compare' },
};

export default function ComparePage() {
  return <CompareClient />;
}
