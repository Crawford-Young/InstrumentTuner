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

for (const [name, edit] of [
  ['as it is', (s: string) => s],
  ['no lock', (s: string) => s.replace('navigator.locks.request(CACHE, async () => {', '(async () => {').replace(/\n  \}\)\n\}\n\n\/\/ The files of this site/, '\n  })()\n}\n\n// The files of this site')],
  ['waits for every file', (s: string) => s.replace(/return Promise\.all\(\n    urls\.map/, "return Promise.allSettled(\n    urls.map").replace(/await cache\.put\(url, file\)\n    \}\),\n  \)/, "await cache.put(url, file)\n    }),\n  ).then((all) => { const bad = all.find((one) => one.status === 'rejected'); if (bad) throw bad.reason })")],
] as const)
  for (const run of [1, 2])
    test(`${name} #${run}`, async ({ page, site }) => {
      test.setTimeout(60_000)
      const log: string[] = []
      const t0 = Date.now()
      let read = 0
      const note = (s: string) => {
        for (const path of site.asked.slice(read)) if (path.startsWith('/say/')) log.push('      ' + decodeURIComponent(path.slice(5)))
        read = site.asked.length
        log.push(`${Date.now() - t0}ms ${s}`)
      }
      await site.deploy('/sw.js', (s) => trace(edit(s)))
      await page.goto(`${site.url}/privacy`)
      const css = (await page.locator('link[rel=stylesheet]').first().getAttribute('href'))!
      const sheet = await (await fetch(site.url + css)).text()
      const fonts = [...sheet.matchAll(/url\("?([^")]+\.woff2)/g)].map((m) => new URL(m[1], site.url + css).pathname)
      const font = fonts.find((f) => !f.includes('.p.'))!
      site.answer(font, (r) => r.writeHead(404).end())
      for (const n of [1, 2, 3]) {
        if (n === 2) site.stopAnswering(font)
        await page.goto(site.url)
        note(`visit ${n} loaded`)
        await page.waitForTimeout(4000)
        note(`visit ${n} +4s: ${await locks(page)} fonts asked ${site.asked.filter((p) => p.startsWith(font)).length}`)
      }
      console.log(`PROBE ${test.info().title}\n  @ ` + log.join('\n  @ '))
    })
