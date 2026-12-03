import type { NextConfig } from 'next'
import createMDX from '@next/mdx'

import { CSP_HEADER_NAME, buildCsp } from './src/lib/csp'

// The CSP ships Report-Only (see src/lib/csp.ts) until production with live ads
// shows a clean console; the other headers are safe on every route.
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
  pageExtensions: ['ts', 'tsx', 'mdx'],
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
}

const withMDX = createMDX({})

export default withMDX(nextConfig)
