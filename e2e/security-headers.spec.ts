import { test, expect } from '@playwright/test'

import { CSP_HEADER_NAME } from '@/lib/csp'

// next.config.ts sets these on every route. The microphone grant is the one that
// can silently break the product: without `microphone=(self)` the browser refuses
// getUserMedia and the tuner never hears anything.
const ROUTES = ['/', '/guides', '/privacy']

for (const route of ROUTES) {
  test(`security headers are served on ${route}`, async ({ request }) => {
    const response = await request.get(route)
    expect(response.status()).toBe(200)
    const headers = response.headers()

    expect(headers['permissions-policy']).toBe('camera=(), microphone=(self), geolocation=()')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(headers['strict-transport-security']).toContain('max-age=63072000')
    expect(headers[CSP_HEADER_NAME.toLowerCase()]).toContain("default-src 'self'")
  })
}

// A browser that kept an old worker would also miss the switch that turns it off.
test('the service worker is always checked for a new version', async ({ request }) => {
  const response = await request.get('/sw.js')
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toBe('no-cache')
})
