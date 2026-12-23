import { test, expect } from '@playwright/test'

// The computed stacks, so it doesn't matter whether the web font arrived in time. They fail if
// library CSS overrides the site's fonts again, or if the generic family at the end goes
// missing, which leaves a visit without the web font in the browser's default serif.
test('the site fonts apply and end in a generic family', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('body')).toHaveCSS('font-family', /^"?Geist"?,.*[ ,]sans-serif$/)
  await expect(page.locator('.font-mono').first()).toHaveCSS(
    'font-family',
    /^"?Geist Mono"?,.*[ ,]monospace$/,
  )
})
