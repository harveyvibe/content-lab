import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@content-lab/core'],
  serverExternalPackages: ['@libsql/client', 'libsql', 'youtubei.js'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
