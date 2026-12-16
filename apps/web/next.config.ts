import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['content-lab.localhost', '*.content-lab.localhost', '*.localhost'],
  transpilePackages: ['@content-lab/core', '@content-lab/mcp'],
  serverExternalPackages: [
    '@libsql/client',
    'libsql',
    'youtubei.js',
    '@modelcontextprotocol/sdk',
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
