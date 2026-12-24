import type { ServerResponse } from 'node:http'

import { expect, type Locator, type Page } from '@playwright/test'

import { press } from '../e2e/support/duel'
import { microphoneHearing } from '../e2e/support/microphone'
import { APP_URL, DEPLOYMENT } from './support/app'
import { test, type Site } from './support/site'

const A2_HZ = 110
const DETECTION_TIMEOUT_MS = 10_000
// Browsers re-check the worker's script only some time after the page has loaded.
const UPDATE_TIMEOUT_MS = 20_000
// Lets the worker finish what it was doing when nothing tells the test that it has.
const SETTLE_MS = 500

const CACHE = 'tuner-offline-1'
const NEXT_CACHE = 'tuner-offline-2'
const NEXT_DEPLOYMENT = 'dpl_second'
const THIRD_DEPLOYMENT = 'dpl_third'

const TAPS_PER_TURN = 4
const TAP_INTERVAL_MS = 120

const FILES = '/_next/static/'
const GUIDE = '/guides/reading-a-chromatic-tuner'
const ANALYTICS = '/_vercel/insights/script.js'

const HEADING = 'A free tuner, metronome and tempo game in your browser'
const NEXT_HEADING = 'The next version of the tuner'
const THIRD_HEADING = 'The third version of the tuner'

test.use(microphoneHearing(A2_HZ))

declare global {
  interface Window {
    clickStarts: number
  }
}

const heading = (page: Page): Locator => page.getByRole('heading', { level: 2 }).first()
const withoutQuery = (path: string): string => path.split('?')[0]

/** The worker is there only once it has stored the page. */
async function workerReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
}

async function firstVisit(page: Page, site: Site): Promise<void> {
  await page.goto(site.url)
  await workerReady(page)
}

/**
 * Nothing of the page that was open before can help the one that opens now. Returns the files
 * that page asks for in vain, as they come. What the server is asked for is no measure: Firefox
 * sometimes guesses which files are needed and asks for them before the page.
 */
async function openOffline(page: Page, site: Site): Promise<readonly string[]> {
  const missing: string[] = []
  await page.goto('about:blank')
  site.disconnect()
  page.on('requestfailed', (request) => {
    if (new URL(request.url()).pathname.startsWith(FILES)) missing.push(request.url())
  })
  await page.goto(site.url)
  return missing
}

async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('tab', { name })
  await tab.click()
  await expect(tab).toHaveAttribute('data-state', 'active')
}

/** The saved set is complete: it shows this version, and nothing it needs is missing. */
async function expectWorksOffline(page: Page, site: Site, version: string): Promise<void> {
  const missing = await openOffline(page, site)
  await expect(heading(page)).toHaveText(version)
  // A tab only opens once the page's scripts have run.
  await openTab(page, 'Metronome')
  expect(missing).toEqual([])
}

const cacheNames = (page: Page): Promise<string[]> => page.evaluate(() => caches.keys())

const registrations = (page: Page): Promise<number> =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)

/** What a cache holds, as sorted paths with their query. */
async function stored(page: Page, cacheName = CACHE): Promise<string[]> {
  const urls = await page.evaluate(async (name) => {
    const requests = await (await caches.open(name)).keys()
    return requests.map(({ url }) => url)
  }, cacheName)
  return urls.map((url) => url.replace(new URL(page.url()).origin, '')).sort()
}

const storedPageHas = (page: Page, text: string): Promise<boolean | undefined> =>
  page.evaluate(
    async ([cacheName, wanted]) => {
      const saved = await (await caches.open(cacheName)).match('/')
      return (await saved?.text())?.includes(wanted)
    },
    [CACHE, text],
  )

/** Waits out the save that the last visit started: the worker holds this lock meanwhile. */
const saveIsOver = (page: Page, cacheName = CACHE): Promise<void> =>
  page.evaluate((name) => navigator.locks.request(name, () => undefined), cacheName)

/** The files the home page names, and the fonts its style sheets name. */
async function filesOfHome(page: Page): Promise<string[]> {
  const urls = await page.evaluate(async () => {
    const html = await (await fetch('/')).text()
    const named = html.match(/\/_next\/static\/[\w./~-]+\?dpl=\w+/g) ?? []
    const fonts = [...document.styleSheets].flatMap(({ href, cssRules }) =>
      [...cssRules]
        .filter((rule) => rule instanceof CSSFontFaceRule)
        .map((rule) => new URL(/url\("?([^")]+)/.exec(rule.cssText)![1], href!).href),
    )
    return [...named, ...fonts]
  })
  const { origin } = new URL(page.url())
  return [...new Set(urls.map((url) => url.replace(origin, '')))].sort()
}

/** A deploy that changes every file of the page, so that each has a new URL. */
async function deployNext(
  page: Page,
  site: Site,
  deployment = NEXT_DEPLOYMENT,
  version = NEXT_HEADING,
): Promise<void> {
  const next = (text: string): string =>
    text.replaceAll(DEPLOYMENT, deployment).replaceAll(HEADING, version)
  const sheets = (await stored(page)).map(withoutQuery).filter((path) => path.endsWith('.css'))
  await Promise.all(['/', ...sheets].map((path) => site.deploy(path, next)))
}

const deployWorker = (site: Site, from: string, to: string): Promise<void> =>
  site.deploy('/sw.js', (source) => source.replaceAll(from, to))

/** The old worker lets go, so the new one can take over and remove everything. */
async function expectSwitchWorks(page: Page, site: Site): Promise<void> {
  await deployWorker(site, 'ENABLED = true', 'ENABLED = false')
  await page.goto(site.url)
  await expect.poll(() => cacheNames(page), { timeout: UPDATE_TIMEOUT_MS }).toEqual([])
  await expect.poll(() => registrations(page)).toBe(0)
}

/** A font for text the page does not have, so that only the worker ever asks for it. */
async function unusedFont(page: Page): Promise<string> {
  const fonts = (await filesOfHome(page)).filter((path) => path.includes('.woff2'))
  return withoutQuery(fonts.find((path) => !path.includes('.p.'))!)
}

async function pageScript(page: Page): Promise<string> {
  return withoutQuery((await filesOfHome(page)).find((path) => path.includes('.js'))!)
}

async function guideScript(page: Page): Promise<string> {
  const home = await filesOfHome(page)
  const html = await page.evaluate(async (path) => (await fetch(path)).text(), GUIDE)
  const scripts = html.match(/\/_next\/static\/[\w./~-]+\.js/g) ?? []
  return scripts.find((path) => !home.map(withoutQuery).includes(path))!
}

test.describe('after one visit, without a connection', () => {
  let missing: readonly string[]

  test.beforeEach(async ({ page, site }) => {
    await page.addInitScript(() => {
      window.clickStarts = 0
      const { start } = OscillatorNode.prototype
      OscillatorNode.prototype.start = function (when?: number) {
        window.clickStarts++
        start.call(this, when)
      }
    })
    await firstVisit(page, site)
    missing = await openOffline(page, site)
  })

  test('the tuner hears a string', async ({ page }) => {
    await openTab(page, 'Tuner')
    await page.getByRole('button', { name: 'Start microphone' }).click()
    await expect(page.getByText(/^Detected 1(09|10|11)\.\d Hz$/)).toBeVisible({
      timeout: DETECTION_TIMEOUT_MS,
    })
    await expect(page.getByText('Target A2 · 110.0 Hz')).toBeVisible()
    expect(missing).toEqual([])
  })

  test('the Note Detector names a note', async ({ page }) => {
    await openTab(page, 'Note Detector')
    await page.getByRole('button', { name: 'Start microphone' }).click()
    await expect(page.getByText(/^1(09|10|11)\.\d Hz$/)).toBeVisible({
      timeout: DETECTION_TIMEOUT_MS,
    })
    expect(missing).toEqual([])
  })

  test('the metronome clicks', async ({ page }) => {
    await openTab(page, 'Metronome')
    await page.getByRole('button', { name: 'Start metronome' }).click()
    await expect.poll(() => page.evaluate(() => window.clickStarts)).toBeGreaterThan(2)
    expect(missing).toEqual([])
  })

  test('a Duel turn can be played', async ({ page }) => {
    await openTab(page, 'Duel')
    await press(page.getByRole('button', { name: /start match/i }))
    await press(page.getByRole('button', { name: /ready/i }))
    const tap = page.getByRole('button', { name: /^tap$/i })
    await press(tap)
    for (let taps = 1; taps < TAPS_PER_TURN; taps++) {
      await page.waitForTimeout(TAP_INTERVAL_MS)
      await tap.click()
    }
    await expect(page.getByText(/P2's turn/i)).toBeVisible()
    expect(missing).toEqual([])
  })

  test('a guide is not answered with the tuner', async ({ page, site }) => {
    // WebKit keeps showing the page that was open when the next one cannot be reached.
    await page.goto('about:blank')
    await expect(page.goto(`${site.url}${GUIDE}`)).rejects.toThrow()
    expect(site.missed).toContain(GUIDE)
    await expect(page.getByRole('tab', { name: 'Tuner' })).toHaveCount(0)
  })
})

test('only the home page and its files are answered and stored', async ({ page, site }) => {
  site.answer(ANALYTICS, (response) =>
    response.writeHead(200, { 'content-type': 'text/javascript' }).end(),
  )
  // Notes each request the worker answers, in a cache of the test's own.
  await site.deploy(
    '/sw.js',
    (source) => `
      const { respondWith } = FetchEvent.prototype
      FetchEvent.prototype.respondWith = function (response) {
        this.waitUntil(caches.open('answered').then((c) => c.put(this.request.url, new Response())))
        respondWith.call(this, response)
      }
      ${source}`,
  )
  await firstVisit(page, site)
  const files = await filesOfHome(page)
  const fonts = files.filter((path) => path.includes('.woff2'))
  // More than the two the page itself loads: a browser picks fonts by the text it has to show.
  expect(fonts.length).toBeGreaterThan(2)
  expect(await stored(page)).toEqual(['/', ...files])

  // From here on every request passes the worker.
  await page.goto(site.url)
  const analyticsBefore = site.asked.filter((path) => path === ANALYTICS).length
  await page.goto(site.url)
  await expect
    .poll(() => site.asked.filter((path) => path === ANALYTICS).length)
    .toBeGreaterThan(analyticsBefore)
  // Another origin, with a path the worker would take on its own.
  await page.evaluate((url) => fetch(url, { mode: 'no-cors' }), `${APP_URL}${files[0]}`)
  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page).toHaveURL(/\/guides$/)
  // Back within the app: the page asks for the data of `/`, not for the page.
  await page.getByRole('link', { name: 'Back to the tuner' }).click()
  await expect(page.getByRole('tab', { name: 'Tuner' })).toBeVisible()
  expect(site.asked.some((path) => path.startsWith('/?_rsc='))).toBe(true)
  await page.goto(`${site.url}${GUIDE}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await saveIsOver(page)
  expect(await stored(page)).toEqual(['/', ...files])
  const answered = await stored(page, 'answered')
  expect(answered).toContain('/')
  expect(answered.some((path) => path.startsWith(FILES))).toBe(true)
  expect(answered.filter((path) => path !== '/' && !path.startsWith(FILES))).toEqual([])
})

test('a new deploy is shown at once and replaces the stored one', async ({ page, site }) => {
  await firstVisit(page, site)
  const before = await stored(page)
  await deployNext(page, site)

  await page.goto(site.url)
  await expect(heading(page)).toHaveText(NEXT_HEADING)
  await saveIsOver(page)
  expect(await stored(page)).toEqual(
    before.map((path) => path.replace(DEPLOYMENT, NEXT_DEPLOYMENT)),
  )
  await expectWorksOffline(page, site, NEXT_HEADING)
})

test('a new deploy with the same files replaces only the page', async ({ page, site }) => {
  await firstVisit(page, site)
  const before = await stored(page)
  await site.deploy('/', (html) => html.replaceAll(HEADING, NEXT_HEADING))

  await page.goto(site.url)
  await expect(heading(page)).toHaveText(NEXT_HEADING)
  await saveIsOver(page)
  expect(await stored(page)).toEqual(before)
  await expectWorksOffline(page, site, NEXT_HEADING)
})

test('the page does not wait until it is stored', async ({ page, site }) => {
  await firstVisit(page, site)
  const font = await unusedFont(page)
  await deployNext(page, site)
  site.answer(font, () => undefined)

  await page.goto(site.url)
  await expect(heading(page)).toHaveText(NEXT_HEADING)
  await expect.poll(() => site.asked).toContain(`${font}?dpl=${NEXT_DEPLOYMENT}`)
  expect(await storedPageHas(page, NEXT_HEADING)).toBe(false)
})

test('two visits at once do not remove each other’s files', async ({ page, site }) => {
  await firstVisit(page, site)
  const font = await unusedFont(page)
  const held: ServerResponse[] = []
  const send = (response: ServerResponse): void => {
    response.writeHead(200, { 'content-type': 'font/woff2' }).end()
  }
  site.answer(font, (response) => held.push(response))
  await deployNext(page, site)
  await page.goto(site.url)
  await expect.poll(() => held.length).toBe(1)

  // The first save still waits for its font when the next deploy is visited.
  await deployNext(page, site, THIRD_DEPLOYMENT, THIRD_HEADING)
  await page.goto(site.url)
  await expect(heading(page)).toHaveText(THIRD_HEADING)
  send(held[0])
  await page.waitForTimeout(SETTLE_MS)
  await expect.poll(() => held.length).toBe(2)
  send(held[1])
  await saveIsOver(page)

  await expectWorksOffline(page, site, THIRD_HEADING)
})

test.describe('a deploy that cannot be stored whole leaves the stored one as it was', () => {
  const failures = [
    ['a script is missing', pageScript, 404, 'text/html'],
    ['a font is missing', unusedFont, 404, 'text/html'],
    ['a font is redirected', unusedFont, 302, 'text/html'],
    ['some page comes instead of a script', pageScript, 200, 'text/html'],
    ['some page comes instead of a font', unusedFont, 200, 'text/html'],
    ['plain text comes instead of a script', pageScript, 200, 'text/plain'],
    ['a font never arrives', unusedFont, undefined, undefined],
  ] as const

  for (const [name, pickFile, status, type] of failures) {
    test(name, async ({ page, site }) => {
      await firstVisit(page, site)
      const before = await stored(page)
      const file = await pickFile(page)
      await deployNext(page, site)
      site.answer(file, (response) => {
        if (status === undefined) response.destroy()
        else response.writeHead(status, { location: '/icon-192.png', 'content-type': type }).end()
      })

      await page.goto(site.url)
      await expect(heading(page)).toHaveText(NEXT_HEADING)
      await saveIsOver(page)
      expect(site.asked).toContain(`${file}?dpl=${NEXT_DEPLOYMENT}`)
      expect(await stored(page)).toEqual(expect.arrayContaining(before))
      await expectWorksOffline(page, site, HEADING)
    })
  }
})

test.describe('an answer that is not the home page is shown but not stored', () => {
  test('some other page', async ({ page, site }) => {
    await firstVisit(page, site)
    site.answer('/', (response) =>
      response
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<h2>Sign in to this Wi-Fi</h2>'),
    )
    await page.goto(site.url)
    await expect(heading(page)).toHaveText('Sign in to this Wi-Fi')
    await saveIsOver(page)
    await expectWorksOffline(page, site, HEADING)
  })

  test('an error', async ({ page, site }) => {
    await firstVisit(page, site)
    site.answer('/', (response) =>
      response.writeHead(500, { 'content-type': 'text/html' }).end('<h2>Broken</h2>'),
    )
    await page.goto(site.url)
    await expect(heading(page)).toHaveText('Broken')
    await saveIsOver(page)
    await expectWorksOffline(page, site, HEADING)
  })

  test('a redirect', async ({ page, site }) => {
    await firstVisit(page, site)
    site.answer('/', (response) => response.writeHead(302, { location: '/privacy' }).end())
    await page.goto(site.url)
    await expect(page).toHaveURL(/\/privacy$/)
    await saveIsOver(page)
    await expectWorksOffline(page, site, HEADING)
  })
})

test('a first visit that could not be stored is made up for by the next', async ({
  page,
  site,
}) => {
  // The fonts are the same here, and this page starts no worker.
  await page.goto(`${site.url}/privacy`)
  const font = await unusedFont(page)
  site.answer(font, (response) => response.writeHead(404).end())

  await page.goto(site.url)
  await expect.poll(() => site.asked).toContain(`${font}?dpl=${DEPLOYMENT}`)
  // WebKit does not list a worker that is still being installed.
  await saveIsOver(page)
  await expect.poll(() => registrations(page)).toBe(0)

  site.stopAnswering(font)
  await firstVisit(page, site)
  await expectWorksOffline(page, site, HEADING)
})

test('storage that fails does not disturb a visit', async ({ page, site }) => {
  // It works while the worker is installed and fails from then on.
  await site.deploy(
    '/sw.js',
    (source) => `
      const failing = (method) => function (...given) {
        if (self.registration.active) return Promise.reject(new DOMException('', 'QuotaExceededError'))
        return method.apply(this, given)
      }
      for (const name of ['open', 'match']) {
        CacheStorage.prototype[name] = failing(CacheStorage.prototype[name])
      }
      ${source}`,
  )
  await firstVisit(page, site)
  await deployNext(page, site)

  await page.goto(site.url)
  await expect(heading(page)).toHaveText(NEXT_HEADING)
  await openTab(page, 'Metronome')
  expect(await storedPageHas(page, NEXT_HEADING)).toBe(false)
})

test('a new worker takes over and removes the caches of the old one', async ({ page, site }) => {
  await firstVisit(page, site)
  const before = await stored(page)
  await page.evaluate(() => caches.open('not-ours'))
  await deployWorker(site, CACHE, NEXT_CACHE)

  await page.goto(site.url)
  await expect
    .poll(() => cacheNames(page), { timeout: UPDATE_TIMEOUT_MS })
    .toEqual(['not-ours', NEXT_CACHE])
  expect(await stored(page, NEXT_CACHE)).toEqual(before)
  await expectWorksOffline(page, site, HEADING)
})

test('a new worker that cannot store the page leaves the old one in charge', async ({
  page,
  site,
}) => {
  await firstVisit(page, site)
  const font = await unusedFont(page)
  await deployWorker(site, CACHE, NEXT_CACHE)
  site.answer(font, (response) => response.writeHead(404).end())

  await page.goto(site.url)
  await expect
    .poll(() => cacheNames(page), { timeout: UPDATE_TIMEOUT_MS })
    .toEqual([CACHE, NEXT_CACHE])
  await saveIsOver(page, NEXT_CACHE)
  await expectWorksOffline(page, site, HEADING)
})

const PAGE_BEGIN_LIMIT_MS = 500

/** The page's other limit stays at 30 seconds, so a test that needs it runs out of time. */
const shortenPageBegin = (site: Site): Promise<void> =>
  site.deploy('/sw.js', (source) =>
    source.replace(/(const BEGIN_LIMIT_MS = )[\d_]+/, `$1${PAGE_BEGIN_LIMIT_MS}`),
  )

test('the stored page is shown when the new one does not begin', async ({ page, site }) => {
  await shortenPageBegin(site)
  await firstVisit(page, site)
  await deployNext(page, site)
  site.answer('/', () => undefined)
  await page.goto(site.url, { timeout: PAGE_BEGIN_LIMIT_MS * 20 })
  await expect(heading(page)).toHaveText(HEADING)
  await openTab(page, 'Metronome')
})

test('a slow page is waited for when none is stored', async ({ page, site }) => {
  await shortenPageBegin(site)
  await firstVisit(page, site)
  await page.evaluate((name) => caches.delete(name), CACHE)
  site.answer('/', (response) => {
    setTimeout(
      () => response.writeHead(200, { 'content-type': 'text/html' }).end('<h2>Late</h2>'),
      PAGE_BEGIN_LIMIT_MS * 4,
    )
  })
  await page.goto(site.url)
  await expect(heading(page)).toHaveText('Late')
})

test.describe('a file that begins but takes its time', () => {
  const SHORT_LIMIT_MS = 1000

  /** Visits with one of the worker's file limits shortened, and picks a file that is not stored. */
  async function visitWithShort(limit: string, page: Page, site: Site): Promise<string> {
    await site.deploy('/sw.js', (source) =>
      source.replace(new RegExp(`(const ${limit} = )[\\d_]+`), `$1${SHORT_LIMIT_MS}`),
    )
    await firstVisit(page, site)
    return guideScript(page)
  }

  const load = (page: Page, file: string): Promise<string> =>
    page.evaluate((url) => fetch(url).then((response) => response.text()), file)

  test('is not cut off by the limit for beginning', async ({ page, site }) => {
    const script = await visitWithShort('FILE_BEGIN_LIMIT_MS', page, site)
    site.answer(script, (response) => {
      response.writeHead(200, { 'content-type': 'text/javascript' }).write('begun, ')
      setTimeout(() => response.end('complete'), SHORT_LIMIT_MS * 3)
    })
    // The first visit's page is not the worker's: it answers from the next one on.
    await page.goto(site.url)
    expect(await load(page, script)).toBe('begun, complete')
  })

  test('is given up in the end: the switch still works', async ({ page, site }) => {
    const script = await visitWithShort('FILE_LIMIT_MS', page, site)
    site.answer(script, (response) => {
      response.writeHead(200, { 'content-type': 'text/javascript' }).write('begun, ')
    })
    await page.goto(`${site.url}${GUIDE}`, { waitUntil: 'commit' })
    await expect.poll(() => site.asked.map(withoutQuery)).toContain(script)
    await page.waitForTimeout(SHORT_LIMIT_MS * 2)
    await expectSwitchWorks(page, site)
  })
})

// WebKit stops the worker 10 seconds after the page is gone, so these use the real limit.
test.describe('leaving while the worker is being installed', () => {
  const GONE_MS = 13_000
  const stalled = (): void => undefined
  const timesAsked = (site: Site, file: string): number =>
    site.asked.filter((path) => withoutQuery(path) === file).length

  test.beforeEach(() => test.slow())

  async function leave(page: Page): Promise<void> {
    await page.goto('about:blank')
    await page.waitForTimeout(GONE_MS)
  }

  test('on the first visit: the next one installs it', async ({ page, site }) => {
    // The fonts are the same here, and this page starts no worker.
    await page.goto(`${site.url}/privacy`)
    const font = await unusedFont(page)
    site.answer(font, stalled)
    await page.goto(site.url)
    await expect.poll(() => timesAsked(site, font)).toBeGreaterThan(0)
    await leave(page)

    site.stopAnswering(font)
    await firstVisit(page, site)
    await expectWorksOffline(page, site, HEADING)
  })

  test('on an update: the switch still works', async ({ page, site }) => {
    await firstVisit(page, site)
    const font = await unusedFont(page)
    const before = timesAsked(site, font)
    site.answer(font, stalled)
    await deployWorker(site, CACHE, NEXT_CACHE)
    await page.goto(site.url)
    await expect
      .poll(() => timesAsked(site, font), { timeout: UPDATE_TIMEOUT_MS })
      .toBeGreaterThan(before)
    await leave(page)

    // Or the visit in there would save the page again, and that waits for the font too.
    site.stopAnswering(font)
    await expectSwitchWorks(page, site)
  })
})

test.describe('a request that never gets an answer', () => {
  const SHORT_LIMIT_MS = 1000
  const PROMPT_MS = 5000
  const stalled = (): void => undefined

  test.beforeEach(async ({ page, site }) => {
    await site.deploy('/sw.js', (source) =>
      // A file that has begun may take its time, and these tests must not depend on that limit.
      source.replace(/(?<!INSTALL|FILE)(_LIMIT_MS = )[\d_]+/g, `$1${SHORT_LIMIT_MS}`),
    )
    await firstVisit(page, site)
    await deployNext(page, site)
  })

  /** The visitor leaves before the worker stops waiting. */
  async function giveUpOn(page: Page, site: Site): Promise<void> {
    await expect(page.goto(site.url, { timeout: SHORT_LIMIT_MS / 2 })).rejects.toThrow()
    await page.goto('about:blank')
  }

  test('for the page: the next visit is not held up', async ({ page, site }) => {
    site.answer('/', stalled)
    await giveUpOn(page, site)
    site.stopAnswering('/')

    const start = Date.now()
    await page.goto(site.url)
    await expect(heading(page)).toHaveText(NEXT_HEADING)
    expect(Date.now() - start).toBeLessThan(PROMPT_MS)
    // In a few of 100 runs Chromium never starts the next visit if the worker is replaced while it
    // still saves this page. A worker that does nothing at all shows the same.
    await saveIsOver(page)
    await expectSwitchWorks(page, site)
  })

  test('for the rest of the page: the next visit is not held up', async ({ page, site }) => {
    site.answer('/', (response) =>
      response.writeHead(200, { 'content-type': 'text/html' }).write('<!doctype html><p>Start'),
    )
    await giveUpOn(page, site)
    await page.waitForTimeout(SHORT_LIMIT_MS * 2)
    site.stopAnswering('/')

    const start = Date.now()
    await page.goto(site.url)
    await expect(heading(page)).toHaveText(NEXT_HEADING)
    expect(Date.now() - start).toBeLessThan(PROMPT_MS)
    await expectSwitchWorks(page, site)
  })

  test('for a script of a guide: the switch still works', async ({ page, site }) => {
    // One the home page does not need, so that the worker does not ask for it on its own.
    const script = await guideScript(page)
    site.answer(script, stalled)
    await page.goto(`${site.url}${GUIDE}`, { waitUntil: 'commit' })
    await expect.poll(() => site.asked.map(withoutQuery)).toContain(script)
    site.stopAnswering(script)
    await expectSwitchWorks(page, site)
  })

  test('for a file only the worker asks for: the switch still works', async ({ page, site }) => {
    const font = await unusedFont(page)
    site.answer(font, stalled)
    await page.goto(site.url)
    await expect.poll(() => site.asked).toContain(`${font}?dpl=${NEXT_DEPLOYMENT}`)
    await expectSwitchWorks(page, site)
  })
})

test.describe('the switch', () => {
  const pages = [
    ['with the page as it was', undefined],
    ['with a page that no longer runs', '<h2>Broken</h2>'],
  ] as const

  for (const [name, brokenPage] of pages) {
    test(`removes the worker and its caches ${name}`, async ({ page, site }) => {
      await firstVisit(page, site)
      expect(await cacheNames(page)).toEqual([CACHE])
      await page.evaluate(() => caches.open('not-ours'))
      await deployWorker(site, 'ENABLED = true', 'ENABLED = false')
      if (brokenPage) {
        site.answer('/', (response) =>
          response.writeHead(200, { 'content-type': 'text/html' }).end(brokenPage),
        )
      }

      await page.goto(site.url)
      await expect
        .poll(() => cacheNames(page), { timeout: UPDATE_TIMEOUT_MS })
        .toEqual(['not-ours'])
      await expect.poll(() => registrations(page)).toBe(0)

      site.stopAnswering('/')
      await page.goto(site.url)
      await openTab(page, 'Metronome')
      expect(await cacheNames(page)).toEqual(['not-ours'])

      await page.goto('about:blank')
      site.disconnect()
      await expect(page.goto(site.url)).rejects.toThrow()
    })
  }

  test('removes the worker even if its caches cannot be removed', async ({ page, site }) => {
    await firstVisit(page, site)
    await site.deploy(
      '/sw.js',
      (source) => `
        CacheStorage.prototype.delete = () => Promise.reject(new Error('Broken'))
        ${source.replace('ENABLED = true', 'ENABLED = false')}`,
    )
    await page.goto(site.url)
    await expect.poll(() => registrations(page), { timeout: UPDATE_TIMEOUT_MS }).toBe(0)
  })
})
