import { test, expect } from '@playwright/test'

import { GUIDES, guidePath } from '@/lib/guides'

import { setBrowserFontSize } from './support/browser-font-size'

// The browser's text size at 150% and 200%, on phones.
const FONT_SIZES_PX = [24, 32] as const
const WIDTHS_PX = [320, 390] as const
const PAGES = ['/guides', '/privacy', '/no-such-page', ...GUIDES.map(({ slug }) => guidePath(slug))]

for (const width of WIDTHS_PX) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 700 } })

    for (const path of PAGES) {
      for (const font of FONT_SIZES_PX) {
        test(`${path} fits with ${font}px text`, { tag: '@devtools' }, async ({ page }) => {
          await setBrowserFontSize(page, font)
          await page.goto(path)
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        })
      }
    }
  })
}
