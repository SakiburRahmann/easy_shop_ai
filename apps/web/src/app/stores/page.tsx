import type { Metadata } from 'next';
import StoresClient from './client';

export const metadata: Metadata = {
  title: 'Stores directory',
  description:
    'Browse independent stores on EasyShop AI — from boutiques to specialists. Visit a store, chat with its AI assistant, and shop its full catalog.',
  alternates: { canonical: '/stores' },
};

export default function StoresPage() {
  return <StoresClient />;
}
