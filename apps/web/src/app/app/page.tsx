import type { Metadata } from 'next';
import { AppShowcase } from '@/components/app-showcase';

export const metadata: Metadata = {
  title: 'Get the app — EasyShop AI for Android',
  description:
    'Download the official EasyShop AI Android app: shop the marketplace, track orders, chat with store AIs and compare products on the go.',
  alternates: { canonical: '/app' },
};

/**
 * Mobile app download page (owner directive 2026-12-06: "make a downloadable
 * mobile app and add that on our website from where I can download it").
 * Static page — the APK is published to the repo's GitHub Releases by
 * .github/workflows/mobile-apk.yml under the rolling tag `mobile-latest`,
 * which keeps the download URL inside AppShowcase stable across builds.
 */
export default function AppPage() {
  return <AppShowcase />;
}
