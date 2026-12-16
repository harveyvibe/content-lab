import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['content-lab.localhost', '*.content-lab.localhost', '*.localhost'],
  transpilePackages: ['@content-lab/core'],
  serverExternalPackages: ['@libsql/client', 'libsql', 'youtubei.js'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
