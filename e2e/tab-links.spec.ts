import { test, expect, type Page } from '@playwright/test'

import { SITE_URL } from '@/lib/site-routes'
import { guidePath } from '@/lib/guides'

const selectedTab = (page: Page) => page.getByRole('tab', { selected: true })

// WebKit logs this for every page served with a report-only policy that collects nothing,
// which is what src/lib/csp.ts serves on purpose.
const WEBKIT_CSP_NOTICE = "was delivered in report-only mode, but does not specify a 'report-to'"

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().includes(WEBKIT_CSP_NOTICE)) return
    errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

const HASH_TABS = [
  { url: '/', name: /^tuner$/i },
  { url: '/#note-detector', name: /note/i },
  { url: '/#metronome', name: /metronome/i },
  { url: '/#duel', name: /duel/i },
  { url: '/#nonsense', name: /^tuner$/i },
]

for (const { url, name } of HASH_TABS) {
  test(`loading ${url} opens its tab with no errors`, async ({ page }) => {
    const errors = collectConsoleErrors(page)
    // The dev server's analytics script comes from another host; being offline there is
    // not an error of this page's.
    await page.route('https://va.vercel-scripts.com/**', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: '' }),
    )
    await page.goto(url)
    await expect(selectedTab(page)).toHaveAccessibleName(name)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`^${SITE_URL}/?$`),
    )
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      new RegExp(`^${SITE_URL}/?$`),
    )
    await expect(page.locator('body')).toBeFocused()
    expect(errors).toEqual([])
  })
}

const GUIDE_LINKS = [
  { slug: 'metronome-basics', link: 'the metronome on this site', name: /metronome/i },
  { slug: 'metronome-duel-guide', link: "this site's metronome", name: /metronome/i },
  { slug: 'metronome-duel-guide', link: 'the metronome', name: /metronome/i },
  { slug: 'metronome-duel-guide', link: 'the tuner', name: /duel/i },
  { slug: 'drop-d-tuning', link: 'the chromatic tuner', name: /^tuner$/i },
]

for (const { slug, link, name } of GUIDE_LINKS) {
  test(`the "${link}" link in ${slug} opens its tool`, async ({ page }) => {
    await page.goto(guidePath(slug))
    await page.locator('article').getByRole('link', { name: link, exact: true }).click()
    await expect(selectedTab(page)).toHaveAccessibleName(name)
  })
}

test('client-side navigation to a hash opens its tab', async ({ page }) => {
  await page.goto(guidePath('metronome-basics'))
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    const { next } = window as unknown as { next: { router: { push: (url: string) => void } } }
    next.router.push('/#metronome')
  })
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)
})

test('choosing a tab updates the hash in place, without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const entries = await page.evaluate(() => window.history.length)
  await page.evaluate(() => window.scrollTo(0, 200))

  await page.getByRole('tab', { name: /metronome/i }).click()
  await expect(page).toHaveURL(/\/#metronome$/)
  expect(await page.evaluate(() => window.scrollY)).toBe(200)

  await page.getByRole('tab', { name: /^tuner$/i }).click()
  await expect(page).toHaveURL(/:\d+\/$/)
  expect(await page.evaluate(() => window.history.length)).toBe(entries)
})

test('a guide then Back returns to the same tab', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.getByRole('tab', { name: /metronome/i }).click()
  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page.getByRole('heading', { name: 'Guides', level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/#metronome$/)
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)

  // And the restored page still follows its tabs.
  await page.getByRole('tab', { name: /duel/i }).click()
  await expect(page).toHaveURL(/\/#duel$/)
  await expect(selectedTab(page)).toHaveAccessibleName(/duel/i)
})

test('a hash change while the page is open switches the tab', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    window.location.hash = '#duel'
  })
  await expect(selectedTab(page)).toHaveAccessibleName(/duel/i)
  await page.goBack()
  await expect(selectedTab(page)).toHaveAccessibleName(/^tuner$/i)
})

test('Back from a guide works after a hash was typed into the address bar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    window.location.hash = '#metronome'
  })
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)
  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page.getByRole('heading', { name: 'Guides', level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/#metronome$/)
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)
})

test('choosing a tab does not cancel a navigation under way', async ({ page }) => {
  // Before the visit: WebKit may miss a route that is added once the page has loaded.
  await page.route('**/guides?_rsc=*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'Guides' }).first().click()
  await page.getByRole('tab', { name: /metronome/i }).click()
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)
  await expect(page.getByRole('heading', { name: 'Guides', level: 1 })).toBeVisible()

  await page.goBack()
  await expect(selectedTab(page)).toHaveAccessibleName(/metronome/i)
})
