import { test } from './support/site'
import type { Page } from '@playwright/test'

const locks = (page: Page) =>
  page.evaluate(async () => {
    const { held, pending } = await navigator.locks.query()
    return `held ${held?.length} pending ${pending?.length}`
  })

const trace = (source: string): string =>
  `const RUN = Math.random().toString(36).slice(2, 6)
   const say = (what) => fetch('/say/' + RUN + '/' + encodeURIComponent(what)).then((r) => r.text()).catch(() => {})
   say('script runs')
  ` +
  source
    .replace('event.waitUntil(storeHome())', "event.waitUntil(storeHome().then(() => say('installed'), async (e) => { await say('install failed ' + e); throw e }))")
    .replace('requireUsable(page)\n', "say('lock got'); requireUsable(page)\n")
    .replace('const cache = await caches.open(CACHE)\n', "const cache = await caches.open(CACHE); say('cache open, ' + (await cache.keys()).length)\n")
    .replace('await storeFiles(cache, files)\n', "await storeFiles(cache, files); say('page files stored')\n")
    .replace('const inCss =', "say('sheet read ' + css.length); const inCss =")

const INSTALL = 'if (ENABLED) event.waitUntil(storeHome())'
const variants: [string, (s: string) => string][] = [
  ['as it is', (s) => s],
  ['deleted on failure', (s) => s.replace(INSTALL, `if (ENABLED) event.waitUntil(storeHome().catch(async (e) => { if (!self.registration.active) say('deleted ' + await caches.delete(CACHE)); throw e }))`)],
  ['deleted at the start', (s) => s.replace(INSTALL, `if (ENABLED) event.waitUntil((async () => { if (!self.registration.active) say('deleted ' + await caches.delete(CACHE)); await storeHome() })())`)],
]
for (const scenario of ['404', 'left halfway'])
  for (const [name, edit] of variants)
    for (const run of [1, 2])
      test(`${scenario}: ${name} #${run}`, async ({ page, site }) => {
        test.setTimeout(90_000)
        const log: string[] = []
        const t0 = Date.now()
        let read = 0
        const note = (s: string) => {
          for (const path of site.asked.slice(read)) if (path.startsWith('/say/')) log.push('      ' + decodeURIComponent(path.slice(5)))
          read = site.asked.length
          log.push(`${Date.now() - t0}ms ${s}`)
        }
        const state = () =>
          page.evaluate(async () => {
            const names = await caches.keys()
            const sizes = await Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).length))
            const r = await navigator.serviceWorker.getRegistrations()
            return `caches ${JSON.stringify(names)} ${sizes} home ${!!(await caches.match('/'))} active ${r[0]?.active?.state}`
          })
        await site.deploy('/sw.js', (s) => {
          const edited = edit(s)
          if (name !== 'as it is' && edited === s) throw new Error('not edited')
          return trace(edited).replace("say('script runs')", "say('script runs'); self.addEventListener('activate', () => say('activate'))").replace('storeHome().', 'storeHome().')
        })
        await page.goto(`${site.url}/privacy`)
        const css = (await page.locator('link[rel=stylesheet]').first().getAttribute('href'))!
        const sheet = await (await fetch(site.url + css)).text()
        const fonts = [...sheet.matchAll(/url\("?([^")]+\.woff2)/g)].map((m) => new URL(m[1], site.url + css).pathname)
        const font = fonts.find((f) => !f.includes('.p.'))!
        const open: { destroy: () => void }[] = []
        site.answer(font, (r) => {
          if (scenario === '404') r.writeHead(404).end()
          else open.push(r)
        })
        await page.goto(site.url)
        await page.waitForTimeout(3000)
        note('visit 1 +3s ' + (await state()))
        await page.goto('about:blank')
        await page.waitForTimeout(5000)
        note('away 5s')
        site.stopAnswering(font)
        open.forEach((r) => r.destroy())
        for (const n of [2, 3]) {
          await page.goto(site.url)
          await page.waitForTimeout(3000)
          note(`visit ${n} +3s ` + (await state()))
        }
        await page.goto('about:blank')
        site.disconnect()
        const ok = await page.goto(site.url).then(() => true, () => false)
        note('OFFLINE ' + ok)
        console.log(`PROBE ${test.info().title}\n  @ ` + log.join('\n  @ '))
      })
