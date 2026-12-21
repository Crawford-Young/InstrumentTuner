import type { NextConfig } from 'next'
import createMDX from '@next/mdx'

import { CSP_HEADER_NAME, buildCsp } from './src/lib/csp'

// The CSP is served Report-Only and enforcing is parked (#36): see CLAUDE.md
// "Content-Security-Policy" before changing it. The other headers are safe on every route.
const isDev = process.env.NODE_ENV === 'development'

const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The tuner needs the microphone on this origin; nothing else gets it.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: CSP_HEADER_NAME, value: buildCsp({ isDev }) },
]

const nextConfig: NextConfig = {
  // Experimental Go route handlers (route.go). Builds need Go on PATH; the
  // version comes from go.mod. Pilot route: src/app/api/go-health/route.go.
  experimental: { goRoutes: true },
  pageExtensions: ['ts', 'tsx', 'mdx'],
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
}

// GFM tables (and strikethrough, task lists) in the guides. Named as a string so
// Turbopack can load it: functions can't cross into Rust.
const withMDX = createMDX({
  // singleTilde off: guide prose writes "~440 Hz" for "about", which must not strike through.
  options: { remarkPlugins: [['remark-gfm', { singleTilde: false }]] },
})

export default withMDX(nextConfig)
