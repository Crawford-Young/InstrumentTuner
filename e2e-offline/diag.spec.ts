import type { Page } from '@playwright/test'
import { test, type Site } from './support/site'

const state = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const regs = (await navigator.serviceWorker.getRegistrations()).map((r) =>
      [r.active?.state, r.waiting?.state, r.installing?.state].join('|'),
    )
    const locks = await navigator.locks.query()
    return JSON.stringify([regs, await caches.keys(), !!navigator.serviceWorker.controller, locks.held?.length, locks.pending?.length])
  })

interface Case {
  readonly name: string
  readonly how: '404' | 'stall' | 'none'
  readonly limit: number
  readonly leave: boolean
  readonly gone: number
}
const CASES: readonly Case[] = [
  { name: '404-stay', how: '404', limit: 8000, leave: false, gone: 13000 },
  { name: '404-leave', how: '404', limit: 8000, leave: true, gone: 13000 },
  { name: 'stall8-stay', how: 'stall', limit: 8000, leave: false, gone: 13000 },
  { name: 'stall8-leave', how: 'stall', limit: 8000, leave: true, gone: 13000 },
  { name: 'stall5-leave', how: 'stall', limit: 5000, leave: true, gone: 13000 },
  { name: 'stall2-leave', how: 'stall', limit: 2000, leave: true, gone: 13000 },
  { name: 'stall8-leave-40', how: 'stall', limit: 8000, leave: true, gone: 40000 },
  { name: 'stall60-leave', how: 'stall', limit: 60000, leave: true, gone: 13000 },
  { name: 'none-leave', how: 'none', limit: 8000, leave: true, gone: 13000 },
]

for (const c of CASES) {
  test(c.name, async ({ page, site }) => {
    test.setTimeout(240_000)
    const start = Date.now()
    const log = (what: string): void =>
      console.log(`PROBE ${c.name} ${((Date.now() - start) / 1000).toFixed(1)} ${what} sw=${site.asked.filter((p) => p === '/sw.js').length}`)
    const watch = async (n: number): Promise<void> => {
      let last = ''
      for (let i = 0; i < n; i++) {
        const s = await state(page)
        if (s !== last) log(s)
        last = s
        await page.waitForTimeout(500)
      }
    }
    const worker = (edit: (t: string) => string): Promise<void> =>
      site.deploy('/sw.js', (t) => edit(t).replace(/(INSTALL_LIMIT_MS = )[\d_]+/, `$1${c.limit}`))
    await worker((t) => t)
    await page.goto(site.url)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
    log('ready')
    const html = await (await fetch(site.url)).text()
    const css = [...html.matchAll(/\/_next\/static\/[\w./~-]+\.css/g)].map(([m]) => m)
    let font = ''
    for (const sheet of new Set(css)) {
      const text = await (await fetch(site.url + sheet)).text()
      for (const [, u] of text.matchAll(/url\(["']?([^"')]+\.woff2)/g)) if (!u.includes('.p.')) font ||= new URL(u, site.url + sheet).pathname
    }
    const asked = (): number => site.asked.filter((p) => p.split('?')[0] === font).length
    const before = asked()
    if (c.how !== 'none')
      site.answer(font, (r) => {
        log('font asked')
        r.on('close', () => log('font closed'))
        if (c.how === '404') r.writeHead(404).end()
      })
    await worker((t) => t.replaceAll('tuner-offline-1', 'tuner-offline-2'))
    await page.goto(site.url)
    log('visited')
    for (let i = 0; i < 200 && c.how !== 'none' && asked() === before; i++) await page.waitForTimeout(100)
    if (c.leave) { await page.goto('about:blank'); log('left'); await page.waitForTimeout(c.gone) }
    else await watch(c.gone / 500)
    await worker((t) => t.replace('ENABLED = true', 'ENABLED = false'))
    for (let v = 1; v <= 3; v++) {
      log(`visit ${v}`)
      await page.goto(site.url)
      await watch(v === 1 ? 60 : 20)
    }
  })
}
