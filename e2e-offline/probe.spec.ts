import { APP_URL, DEPLOYMENT } from './support/app'
import { test } from './support/site'
import { expect, type Page } from '@playwright/test'

const regs = (page: Page) =>
  page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map(
      (r) => `i:${r.installing?.state} w:${r.waiting?.state} a:${r.active?.state}`,
    ),
  )
void APP_URL
for (const [name, wait, status, noStore] of [
  ['as the test', 0, 404, false],
  ['settle 3 s before the second visit', 3000, 404, false],
  ['settle, no-store on the 404', 3000, 404, true],
  ['settle, 500', 3000, 500, false],
  ['settle, dropped connection', 3000, 0, false],
] as const)
  for (const run of [1, 2])
    test(`${name} #${run}`, async ({ page, site }) => {
      test.setTimeout(60_000)
      const log: string[] = []
      const t0 = Date.now()
      const note = (s: string) => log.push(`${Date.now() - t0}ms ${s}`)
      await page.goto(`${site.url}/privacy`)
      const css = (await page.locator('link[rel=stylesheet]').first().getAttribute('href'))!
      const sheet = await (await fetch(site.url + css)).text()
      const html = await (await fetch(site.url)).text()
      const fonts = [...sheet.matchAll(/url\("?([^")]+\.woff2)/g)].map((m) => new URL(m[1], site.url + css).pathname)
      const font = fonts.find((f) => !f.includes('.p.'))!
      void html
      site.answer(font, (r) => {
        if (status === 0) return void r.destroy()
        r.writeHead(status, noStore ? { 'cache-control': 'no-store' } : {}).end()
      })
      const from = site.asked.length
      await page.goto(site.url)
      note('visit 1 loaded')
      await expect.poll(() => site.asked.slice(from).some((p) => p.startsWith(font)), { timeout: 15000 }).toBe(true)
      note('font asked; regs ' + JSON.stringify(await regs(page)))
      await expect.poll(async () => (await regs(page)).length, { timeout: 15000 }).toBe(0)
      note('regs 0')
      await page.waitForTimeout(wait)
      note('regs ' + JSON.stringify(await regs(page)))
      site.stopAnswering(font)
      const visit = async (n: number): Promise<boolean> => {
        const at = site.asked.length
        await page.goto(site.url)
        const ready = await page.evaluate(() =>
          Promise.race([
            navigator.serviceWorker.ready.then(() => true),
            new Promise<boolean>((r) => setTimeout(() => r(false), 6000)),
          ]),
        )
        const asked = site.asked.slice(at)
        note(
          `visit ${n}: ready=${ready} regs=${JSON.stringify(await regs(page))} asked ${asked.length}, sw.js ${asked.filter((p) => p.startsWith('/sw.js')).length}, / ${asked.filter((p) => p === '/').length}, font ${asked.filter((p) => p.startsWith(font)).length}`,
        )
        if (!ready)
          note(
            'manual register: ' +
              (await page.evaluate(async () => {
                try {
                  const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
                  return `ok i:${r.installing?.state} a:${r.active?.state}`
                } catch (e) {
                  return String(e)
                }
              })),
          )
        return ready
      }
      for (const n of [2, 3, 4]) if (await visit(n)) break
      console.log(`PROBE ${test.info().title} ${DEPLOYMENT}\n  @ ` + log.join('\n  @ '))
    })
