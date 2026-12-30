import type { NextConfig } from 'next';
import { buildSecurityHeaders } from './src/lib/security/http';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  typescript: {
    ignoreBuildErrors: false
  },
  images: {
    remotePatterns: []
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';
    const headers = Object.entries(buildSecurityHeaders(isDev)).map(([key, value]) => ({ key, value }));

    return [
      {
        source: '/:path*',
        headers
      },
      ...(isDev
        ? []
        : [
            {
              source: '/_next/static/:path*',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
              ]
            }
          ])
    ];
  }
};
export default nextConfig;
