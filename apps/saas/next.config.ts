import type { NextConfig } from 'next';

function resolveAllowedDevOrigins(): string[] {
  const origins = new Set<string>(['*.localhost']);
  for (const raw of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.BETTER_AUTH_URL,
  ]) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      const { hostname } = new URL(
        trimmed.startsWith('http://') || trimmed.startsWith('https://')
          ? trimmed
          : `https://${trimmed}`,
      );
      if (hostname) {
        origins.add(hostname);
        if (!hostname.startsWith('www.') && hostname.includes('.')) {
          origins.add(`www.${hostname}`);
        }
      }
    } catch {
      // ignore malformed URL
    }
  }
  return Array.from(origins);
}

const nextConfig: NextConfig = {
  allowedDevOrigins: resolveAllowedDevOrigins(),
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
