import { test, expect, type APIRequestContext } from '@playwright/test'
import type { MetadataRoute } from 'next'

import { SITE_URL, siteRoutes } from '@/lib/site-routes'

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

interface ImageSize {
  readonly width: number
  readonly height: number
}

const SHARE_IMAGE_SIZE: ImageSize = { width: 1200, height: 630 }
const APPLE_ICON_SIZE: ImageSize = { width: 180, height: 180 }

// Reads the served tags, not the DOM: share crawlers don't run scripts.
function metaContent(html: string, key: string): string | undefined {
  return html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]
}

async function expectPng(request: APIRequestContext, url: string, size: ImageSize): Promise<void> {
  const response = await request.get(url)
  expect(response.status(), url).toBe(200)
  expect(response.headers()['content-type'], url).toBe('image/png')
  const body = await response.body()
  // PNG IHDR: width and height are the big-endian words at bytes 16 and 20.
  expect({ width: body.readUInt32BE(16), height: body.readUInt32BE(20) }, url).toEqual(size)
}

for (const route of siteRoutes()) {
  test(`${route} serves the share image as og:image and twitter:image`, async ({
    request,
    baseURL,
  }) => {
    const response = await request.get(route)
    expect(response.status()).toBe(200)
    const html = await response.text()
    // `next dev` points social images at itself, and a Vercel preview build at its own
    // deployment. Every other build uses metadataBase.
    const isDev = response.headers()['content-security-policy-report-only'].includes('unsafe-eval')
    const origin = isDev ? new URL(baseURL!).origin : SITE_URL

    for (const prefix of ['og', 'twitter']) {
      const image = metaContent(html, `${prefix}:image`)
      expect(image, `${prefix}:image`).toBeDefined()
      const url = new URL(image!)
      expect(url.origin).toBe(origin)
      expect(metaContent(html, `${prefix}:image:alt`)).toContain('Cy&#x27;s Music')
      expect(metaContent(html, `${prefix}:image:type`)).toBe('image/png')
      expect(metaContent(html, `${prefix}:image:width`)).toBe(String(SHARE_IMAGE_SIZE.width))
      expect(metaContent(html, `${prefix}:image:height`)).toBe(String(SHARE_IMAGE_SIZE.height))
      await expectPng(request, url.pathname + url.search, SHARE_IMAGE_SIZE)
    }
    expect(metaContent(html, 'twitter:card')).toBe('summary_large_image')
  })
}

test('the apple touch icon is linked and served at 180x180', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  await expectPng(request, href!, APPLE_ICON_SIZE)
})

test('the web manifest is linked and every icon it lists is served', async ({ page, request }) => {
  await page.goto('/guides')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const response = await request.get(href!)
  expect(response.headers()['content-type']).toContain('application/manifest+json')
  const { icons } = (await response.json()) as MetadataRoute.Manifest
  expect(icons).toHaveLength(3)
  for (const icon of icons!) {
    const [width, height] = icon.sizes!.split('x').map(Number)
    await expectPng(request, icon.src, { width, height })
  }
})

// The circle's radius as a share of the icon's width.
const SAFE_ZONE_RADIUS = 0.4
const RGBA_CHANNELS = 4

// Android may crop a maskable icon to a circle of 80% of its width: everything
// outside that circle must be plain background.
test('the maskable icon keeps its artwork inside the safe zone', async ({ page }) => {
  await page.goto('/privacy')
  const strayPixels = await page.evaluate(
    async ([safeRadius, channels]) => {
      const manifest = await (await fetch('/manifest.webmanifest')).json()
      const icon = manifest.icons.find(
        (entry: { purpose?: string }) => entry.purpose === 'maskable',
      )
      const image = new Image()
      image.src = icon.src
      await image.decode()
      const { width } = image
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = width
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, width, width)
      const background = data.slice(0, 3)
      let stray = 0
      for (let y = 0; y < width; y++) {
        for (let x = 0; x < width; x++) {
          if (Math.hypot(x + 0.5 - width / 2, y + 0.5 - width / 2) <= width * safeRadius) continue
          const at = (y * width + x) * channels
          if (background.some((channel, i) => data[at + i] !== channel)) stray++
        }
      }
      return stray
    },
    [SAFE_ZONE_RADIUS, RGBA_CHANNELS] as const,
  )
  expect(strayPixels).toBe(0)
})
