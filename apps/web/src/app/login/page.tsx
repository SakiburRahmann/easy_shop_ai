import type { Metadata } from 'next';
import LoginClient from './client';

export const metadata: Metadata = {
  title: 'Sign in',
  description:
    'Sign in to EasyShop AI to check out faster, chat with stores, manage orders, and follow your favorite sellers.',
  alternates: { canonical: '/login' },
  robots: { index: false, follow: true },
};

export default function LoginPage() {
  return <LoginClient />;
}
