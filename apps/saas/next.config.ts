import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['*.localhost'],
  transpilePackages: [
    '@content-lab/core',
    '@content-lab/cloud',
    '@content-lab/ui',
    '@content-lab/mcp',
  ],
  serverExternalPackages: [
    '@libsql/client',
    'libsql',
    'youtubei.js',
    '@modelcontextprotocol/sdk',
    'undici',
  ],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
