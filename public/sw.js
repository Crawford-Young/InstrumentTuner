// Keeps the home page and its files, so that the tools open without a connection.
// It answers only `/` and the files under /_next/static/; every other request is the browser's.

// The way back. With `false`, browsers that have this worker remove it and its caches on their
// next visit, and new ones never use it.
const ENABLED = true

const CACHE_PREFIX = 'tuner-offline-'
// Raise the number when the worker changes what it stores: the new version then starts afresh.
const CACHE = 'tuner-offline-1'

const HOME = '/'
const FILES = '/_next/static/'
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
  await save(await fetch(HOME, { cache: 'no-cache' }))
}

function answerHome(event) {
  const live = fetch(event.request)
  // Copied before the browser reads it, and stored without the visitor waiting for that.
  const stored = live.then((page) => save(page.clone()))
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
  event.respondWith(saved(event.request).then((file) => file ?? fetch(event.request)))
}

// Storage can be blocked or broken; the network then has to do.
function saved(request) {
  return caches.match(request, { cacheName: CACHE }).catch(() => undefined)
}

// The page is stored last, so that what is stored always has all its files. The lock keeps two
// visits at once from removing each other's.
function save(page) {
  return navigator.locks.request(CACHE, async () => {
    requireUsable(page)
    // No page means that an earlier save failed halfway. WebKit cannot use what that left behind.
    if (!(await caches.match(HOME, { cacheName: CACHE }))) await caches.delete(CACHE)
    const cache = await caches.open(CACHE)
    const files = named(await page.clone().text(), NAMED_IN_PAGE, self.location.href)
    await storeFiles(cache, files)
    for (const sheet of files.filter((url) => new URL(url).pathname.endsWith('.css'))) {
      const css = await (await cache.match(sheet)).text()
      const inCss = named(css, NAMED_IN_CSS, sheet)
      await storeFiles(cache, inCss)
      files.push(...inCss)
    }
    await cache.put(HOME, page)

    const current = new Set([new URL(HOME, self.location.href).href, ...files])
    for (const request of await cache.keys()) {
      if (!current.has(request.url)) await cache.delete(request)
    }
  })
}

// The files of this site that a text names, as whole URLs.
function named(text, pattern, base) {
  const urls = Array.from(text.matchAll(pattern), ([whole, inner]) => new URL(inner ?? whole, base))
  const ours = urls.filter(
    ({ origin, pathname }) => origin === self.location.origin && pathname.startsWith(FILES),
  )
  return [...new Set(ours.map(({ href }) => href))]
}

function storeFiles(cache, urls) {
  return Promise.all(
    urls.map(async (url) => {
      // The name of a file changes with its content.
      if (await cache.match(url)) return
      const file = await fetch(url)
      requireUsable(file)
      await cache.put(url, file)
    }),
  )
}

function requireUsable(response) {
  if (response.status !== 200 || response.type !== 'basic' || response.redirected) {
    throw new Error(`Not stored: ${response.url} (${response.status})`)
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
