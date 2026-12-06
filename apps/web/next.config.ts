import type { NextConfig } from 'next';
import { supabaseImageHost } from './src/lib/site-config';

const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      // Supabase project host derived from NEXT_PUBLIC_SUPABASE_URL
      // (lib/site-config) instead of a hardcoded string literal.
      { protocol: 'https', hostname: supabaseImageHost() },
    ],
  },
  transpilePackages: ['@easyshop/shared', 'motion'],
};

export default nextConfig;
