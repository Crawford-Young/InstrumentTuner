import { test, expect } from '@playwright/test'

import { SITE_URL, siteRoutes } from '@/lib/site-routes'
import { GUIDES, guidePath } from '@/lib/guides'

test('the guides hub renders with canonical metadata and no ad unit', async ({ page }) => {
  await page.goto('/guides')
  await expect(page.getByRole('heading', { name: 'Guides', level: 1 })).toBeVisible()

  const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content')
  expect(ogUrl).toBe(`${SITE_URL}/guides`)

  await expect(page.locator('ins.adsbygoogle')).toHaveCount(0)
})

for (const guide of GUIDES) {
  test(`guide page "${guide.slug}" renders with canonical metadata and no ad unit`, async ({
    page,
  }) => {
    const response = await page.goto(guidePath(guide.slug))
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content')
    expect(ogUrl).toBe(`${SITE_URL}${guidePath(guide.slug)}`)

    // Ads are env-gated on NEXT_PUBLIC_ADSENSE_CLIENT/_SLOT, unset in e2e.
    await expect(page.locator('ins.adsbygoogle')).toHaveCount(0)
  })
}

// Tailwind's reset removes list markers, so a list type the article styles miss loses its numbers.
test('numbered steps in a guide show their numbers', async ({ page }) => {
  await page.goto(guidePath('drop-d-tuning'))
  const steps = page.locator('article ol').first()
  await expect(steps.locator('> li').first()).toBeVisible()
  await expect(steps).toHaveCSS('list-style-type', 'decimal')
})

test('sitemap.xml lists the guides hub and every guide route', async ({ request }) => {
  const response = await request.get('/sitemap.xml')
  const body = await response.text()
  for (const route of siteRoutes()) {
    if (route === '/' || route === '/privacy') continue
    expect(body).toContain(route)
  }
})

test('the homepage header links to the guides hub', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page).toHaveURL(/\/guides$/)
  await expect(page.getByRole('heading', { name: 'Guides', level: 1 })).toBeVisible()
})

// GFM tables need remark-gfm; without it MDX renders them as pipe-text paragraphs.
// Counts are written from the MDX sources: every table, and those keyed by string.
interface GuideTables {
  readonly slug: string
  readonly tables: number
  readonly stringTables: number
}

const GUIDE_TABLES: readonly GuideTables[] = [
  { slug: 'dadgad-tuning', tables: 1, stringTables: 1 },
  { slug: 'open-g-and-open-d-tuning', tables: 2, stringTables: 2 },
  { slug: 'standard-tuning-reference', tables: 3, stringTables: 2 },
]

for (const { slug, tables, stringTables } of GUIDE_TABLES) {
  test(`guide page "${slug}" renders its tuning tables as tables`, async ({ page }) => {
    await page.goto(guidePath(slug))
    await expect(page.getByRole('table')).toHaveCount(tables)
    await expect(page.getByRole('columnheader', { name: 'String' })).toHaveCount(stringTables)
    await expect(page.getByText('| String')).toHaveCount(0)
  })
}

// Padding on the cells keeps neighbouring columns apart. Measured on the text itself, since
// the cell boxes always touch. The smallest padding is 12px; WebKit rounds text widths, which
// takes a fraction of a pixel off.
const MIN_COLUMN_GAP_PX = 11.5
const TABLE_WIDTHS = [320, 375, 1280] as const

for (const { slug } of GUIDE_TABLES) {
  for (const width of TABLE_WIDTHS) {
    test(`guide page "${slug}" keeps table columns apart at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(guidePath(slug))
      await expect(page.getByRole('table').first()).toBeVisible()

      const layout = await page.evaluate(() => {
        const textBox = (node: Element): DOMRect => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return range.getBoundingClientRect()
        }
        const tables = [...document.querySelectorAll<HTMLTableElement>('article table')].map(
          (table) => {
            const rows = [...table.rows].map((row) => [...row.cells].map(textBox))
            const columns = rows[0].map((_, i) => rows.map((row) => row[i].left))
            return {
              minGap: Math.min(
                ...rows.flatMap((row) => row.slice(1).map((box, i) => box.left - row[i].right)),
              ),
              firstColumnOffset: Math.max(
                ...columns[0].map((left) =>
                  Math.abs(left - textBox(document.querySelector('article p')!).left),
                ),
              ),
              columnSpread: Math.max(
                ...columns.map((lefts) => Math.max(...lefts) - Math.min(...lefts)),
              ),
              overflow: table.scrollWidth - table.clientWidth,
            }
          },
        )
        const root = document.documentElement
        return { tables, pageOverflow: root.scrollWidth - root.clientWidth }
      })

      expect(layout.pageOverflow).toBeLessThanOrEqual(0)
      for (const table of layout.tables) {
        expect(table.minGap).toBeGreaterThanOrEqual(MIN_COLUMN_GAP_PX)
        expect(table.firstColumnOffset).toBeLessThan(1)
        expect(table.columnSpread).toBeLessThan(1)
        expect(table.overflow).toBeLessThanOrEqual(0)
      }
    })
  }
}
