import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'svalsqonflrvtmvrnafa.supabase.co' },
    ],
  },
  transpilePackages: ['@easyshop/shared', 'motion'],
};

export default nextConfig;
