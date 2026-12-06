import type { Metadata } from 'next';
import RegisterClient from './client';

export const metadata: Metadata = {
  title: 'Create your account',
  description:
    'Create a free EasyShop AI account — shop the marketplace, follow stores, and become a seller whenever you like.',
  alternates: { canonical: '/register' },
  robots: { index: false, follow: true },
};

export default function RegisterPage() {
  return <RegisterClient />;
}
