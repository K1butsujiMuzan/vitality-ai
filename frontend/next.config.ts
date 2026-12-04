import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ]
  },
  async rewrites() {
    const authURL = (
      process.env.AUTH_API_URL || 'https://vitality-ai.duckdns.org/api/auth'
    ).replace(/\/$/, '')
    return [
      'sign-in/social',
      'sign-out',
      'callback/google',
      'callback/github',
      'verify-email',
    ].map((path) => ({
      source: `/api/auth/${path}`,
      destination: `${authURL}/${path}`,
    }))
  },
}

export default nextConfig
