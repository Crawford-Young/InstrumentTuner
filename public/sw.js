// Keeps the home page and its files, so that the tools open without a connection.
// It answers only `/` and the files under /_next/static/; every other request is the browser's.

// The way back. With `false`, browsers that have this worker remove it and its caches on their
// next visit, and new ones never use it.
const ENABLED = true

const CACHE_PREFIX = 'tuner-offline-'
// Raise the number when the worker changes what it stores: the new version then starts afresh.
const CACHE = 'tuner-offline-1'

// A request without an answer must not keep this worker busy: a busy worker holds up the one that
// replaces it, the way back included, and in Chromium every later visit to the same page.
const BEGIN_LIMIT_MS = 5_000
const PAGE_LIMIT_MS = 30_000
const SAVE_LIMIT_MS = 30_000
const FILE_BEGIN_LIMIT_MS = 30_000
// Long, because on a very slow connection a file that is still arriving must not be cut off.
const FILE_LIMIT_MS = 300_000
// WebKit stops a worker 10 seconds after its last page is gone. If that interrupts an install, it
// never looks for a newer worker again until the browser restarts.
const INSTALL_LIMIT_MS = 8_000

const HOME = '/'
const FILES = '/_next/static/'
// A wrong answer that is stored would break the page until the next deploy.
const TYPES = { js: 'javascript', css: 'css' }
// Attributes, and the escaped strings of the page's inline data. A query is part of the name.
const NAMED_IN_PAGE = /\/_next\/static\/[^"'\\\s<>]+/g
const NAMED_IN_CSS = /url\(\s*["']?([^"')]+)/g

self.addEventListener('install', (event) => {
  self.skipWaiting()
  // If this fails the browser drops this version, and the one before it keeps working.
  if (ENABLED) event.waitUntil(storeHome())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(ENABLED ? removeCaches((name) => name !== CACHE) : retire())
})

if (ENABLED) {
  self.addEventListener('fetch', (event) => {
    const { method, mode, url } = event.request
    const { origin, pathname } = new URL(url)
    if (method !== 'GET' || origin !== self.location.origin) return
    if (mode === 'navigate' && pathname === HOME) answerHome(event)
    else if (pathname.startsWith(FILES)) answerFile(event)
  })
}

// The page itself does not see requests made before the worker was there, so fetch it anew.
async function storeHome() {
  const signal = AbortSignal.timeout(INSTALL_LIMIT_MS)
  await save(await fetch(HOME, { cache: 'no-cache', signal }), signal)
}

function answerHome(event) {
  const live = fetchHome(event.request)
  // Copied before the browser reads it, and stored without the visitor waiting for that.
  const stored = live.then((page) => save(page.clone(), AbortSignal.timeout(SAVE_LIMIT_MS)))
  event.waitUntil(stored.catch(() => undefined))
  event.respondWith(
    live.catch(async (offline) => {
      const page = await saved(HOME)
      if (page) return page
      throw offline
    }),
  )
}

function answerFile(event) {
  event.respondWith(saved(event.request).then((file) => file ?? fetchFile(event.request)))
}

async function fetchFile(request) {
  const controller = new AbortController()
  const beginLimit = setTimeout(() => controller.abort(), FILE_BEGIN_LIMIT_MS)
  setTimeout(() => controller.abort(), FILE_LIMIT_MS)
  const file = await fetch(request, { signal: controller.signal })
  clearTimeout(beginLimit)
  return file
}

// Gives up when the answer is not complete in time, or has not even begun and a page is stored.
async function fetchHome(request) {
  const controller = new AbortController()
  let begun = false
  setTimeout(() => controller.abort(), PAGE_LIMIT_MS)
  setTimeout(async () => {
    if (!begun && (await saved(HOME)) && !begun) controller.abort()
  }, BEGIN_LIMIT_MS)
  const page = await fetch(request, { signal: controller.signal })
  begun = true
  return page
}

// Storage can be blocked or broken; the network then has to do.
function saved(request) {
  return caches.match(request, { cacheName: CACHE }).catch(() => undefined)
}

// The page is stored last, so that what is stored always has all its files. The lock keeps two
// visits at once from removing each other's.
function save(page, signal) {
  requireUsable(page)
  return navigator.locks.request(CACHE, { signal }, async () => {
    const html = await page.text()
    const files = named(html, NAMED_IN_PAGE, self.location.href)
    if (files.length === 0) throw new Error('Not stored: some other page')

    // No page means that an earlier save failed halfway. In a private window WebKit cannot use
    // what that left behind.
    if (!(await caches.match(HOME, { cacheName: CACHE }))) await caches.delete(CACHE)
    const cache = await caches.open(CACHE)
    await storeFiles(cache, files, signal)
    for (const sheet of files.filter((url) => new URL(url).pathname.endsWith('.css'))) {
      const css = await (await cache.match(sheet)).text()
      const inCss = named(css, NAMED_IN_CSS, sheet)
      await storeFiles(cache, inCss, signal)
      files.push(...inCss)
    }
    await cache.put(HOME, copyOf(page, html))

    const current = new Set([new URL(HOME, self.location.href).href, ...files])
    for (const request of await cache.keys()) {
      if (!current.has(request.url)) await cache.delete(request)
    }
  })
}

// A new response, because the one from the network keeps the address with the visitor's query.
function copyOf(page, html) {
  const headers = new Headers(page.headers)
  // They describe the bytes that were sent, not the text.
  headers.delete('content-encoding')
  headers.delete('content-length')
  return new Response(html, { headers })
}

// The files of this site that a text names, as whole URLs.
function named(text, pattern, base) {
  const urls = Array.from(text.matchAll(pattern), ([whole, inner]) => new URL(inner ?? whole, base))
  const ours = urls.filter(
    ({ origin, pathname }) => origin === self.location.origin && pathname.startsWith(FILES),
  )
  return [...new Set(ours.map(({ href }) => href))]
}

async function storeFiles(cache, urls, signal) {
  const files = await Promise.allSettled(
    urls.map(async (url) => {
      // The name of a file changes with its content.
      if (await cache.match(url)) return
      const file = await fetch(url, { signal })
      requireUsable(file)
      requireType(file, new URL(url).pathname.split('.').pop())
      await cache.put(url, file)
    }),
  )
  // Only now, because the lock must not be let go while some are still being stored.
  const failed = files.find(({ status }) => status === 'rejected')
  if (failed) throw failed.reason
}

function requireUsable(response) {
  if (response.status !== 200 || response.type !== 'basic' || response.redirected) {
    throw new Error(`Not stored: ${response.url} (${response.status})`)
  }
}

function requireType({ headers, url }, extension) {
  const type = headers.get('content-type') ?? ''
  const wanted = TYPES[extension]
  if (wanted ? !type.includes(wanted) : type.includes('html')) {
    throw new Error(`Not stored: ${url} (${type})`)
  }
}

async function removeCaches(unwanted) {
  const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX))
  await Promise.all(names.filter(unwanted).map((name) => caches.delete(name)))
}

async function retire() {
  try {
    await removeCaches(() => true)
  } finally {
    await self.registration.unregister()
  }
}
