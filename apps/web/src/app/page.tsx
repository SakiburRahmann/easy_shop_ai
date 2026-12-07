import type { Metadata } from 'next';
import HomeClient from './home-client';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/**
 * Server wrapper for the homepage. Metadata lives HERE (server component) so
 * the static export bakes a raw-HTML `<link rel="canonical">` into the shell
 * — every other primary route (PDP/storefront via #224, /stores /compare
 * /login /register via static `alternates`) already ships one; the homepage
 * and /app were the only crawl surfaces without a raw canonical (verified
 * live 2026-12-08). The interactive tree is unchanged: all 435 lines moved
 * verbatim into ./home-client.tsx (same pattern as /search).
 */
export default function HomePage() {
  return <HomeClient />;
}
