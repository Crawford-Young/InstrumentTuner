// Content-Security-Policy for every route, shipped as Report-Only first (#27):
// the AdSense loader and its ad iframes pull from a wide, shifting set of Google
// hosts that can only be confirmed with live ads in production. Enforcing is
// parked (#36): see CLAUDE.md "Content-Security-Policy" before changing this.

// Hosts AdSense's loader, ad iframes, and ad-quality checks reach.
export const ADSENSE_HOSTS: readonly string[] = [
  'https://pagead2.googlesyndication.com',
  'https://tpc.googlesyndication.com',
  'https://*.googlesyndication.com',
  'https://*.doubleclick.net',
  'https://*.google.com',
  'https://*.adtrafficquality.google',
  'https://fundingchoicesmessages.google.com',
]

// Vercel Analytics serves its script from /_vercel/insights in production
// (same origin); `next dev` loads the debug build from this host.
const VERCEL_ANALYTICS_DEV_HOST = 'https://va.vercel-scripts.com'

export const CSP_HEADER_NAME = 'Content-Security-Policy-Report-Only'

export interface CspOptions {
  readonly isDev: boolean
}

export function buildCsp({ isDev }: CspOptions): string {
  const ads = ADSENSE_HOSTS.join(' ')
  // Next.js inlines bootstrap and theme scripts, so script-src needs
  // 'unsafe-inline' (no nonces: they would force dynamic rendering; see #36).
  // React's dev build also needs eval for stack reconstruction.
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'", VERCEL_ANALYTICS_DEV_HOST] : []),
    ads,
  ].join(' ')

  const directives: readonly string[] = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    // Ad creatives load images from arbitrary advertiser CDNs.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${isDev ? `${VERCEL_ANALYTICS_DEV_HOST} ` : ''}${ads}`,
    `frame-src ${ads}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ]
  return directives.join('; ')
}
