import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  async rewrites() {
    const authURL = (
      process.env.AUTH_API_URL || 'http://vitality-ai.duckdns.org/api/auth'
    ).replace(/\/$/, '')
    return [{ source: '/api/auth/:path*', destination: `${authURL}/:path*` }]
  },
}

export default nextConfig
