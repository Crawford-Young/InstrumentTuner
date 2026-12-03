import { test, expect } from '@playwright/test'

import { SITE_URL } from '@/lib/site-routes'

const PUBLISHER_LINE = 'google.com, pub-4628379278051632, DIRECT, f08c47fec0942fa0'

test('ads.txt serves the publisher line as plain text', async ({ request }) => {
  const response = await request.get('/ads.txt')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toContain('text/plain')
  expect(await response.text()).toContain(PUBLISHER_LINE)
})

test('robots.txt is served and references the sitemap', async ({ request }) => {
  const response = await request.get('/robots.txt')
  expect(response.status()).toBe(200)
  expect(await response.text()).toContain('Sitemap:')
})

test('sitemap.xml is served and lists the privacy page', async ({ request }) => {
  const response = await request.get('/sitemap.xml')
  expect(response.status()).toBe(200)
  expect(await response.text()).toContain('/privacy')
})

test('privacy page is reachable', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { name: /privacy policy/i, level: 1 })).toBeVisible()
})

test('unknown paths return a real 404 status', async ({ request }) => {
  expect((await request.get('/definitely-not-a-real-page')).status()).toBe(404)
})

// No "homepage renders no ad unit" check here: e2e runs with the ad env unset,
// where AdBanner renders nothing anyway, so it could never fail.
// src/__tests__/home-ads-configured.test.tsx renders the homepage with ads
// configured instead.

// This host advertised no canonical origin at all before the openGraph block —
// no metadataBase either. metadataBase alone would not have been enough: it only
// resolves relative urls inside other metadata fields, so the block is what
// actually emits og:url.
test('canonical metadata advertises the production origin', async ({ page }) => {
  await page.goto('/')
  const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content')
  expect(ogUrl).toBe(SITE_URL)
})

// AdSense site verification must be in the server-rendered HTML, not injected by JS.
test('every page serves the AdSense verification meta tag in raw HTML', async ({ request }) => {
  for (const route of ['/', '/guides', '/privacy', '/guides/drop-d-tuning', '/no-such-page']) {
    const html = await (await request.get(route)).text()
    expect(html, route).toContain(
      '<meta name="google-adsense-account" content="ca-pub-4628379278051632"/>',
    )
  }
})

test('a 404 serves no canonical or og:url of its own', async ({ page }) => {
  const response = await page.goto('/definitely-not-a-real-page')
  expect(response?.status()).toBe(404)
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
  await expect(page.locator('meta[property="og:url"]')).toHaveCount(0)
})

const CANONICAL_ROUTES: readonly string[] = ['/', '/guides', '/privacy', '/guides/drop-d-tuning']

for (const route of CANONICAL_ROUTES) {
  test(`${route} declares its own canonical and og:url`, async ({ page }) => {
    const response = await page.goto(route)
    expect(response?.status()).toBe(200)
    const expected = route === '/' ? SITE_URL : `${SITE_URL}${route}`
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', expected)
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', expected)
  })
}
