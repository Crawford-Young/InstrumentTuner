import { useSyncExternalStore } from 'react'

export type Mode = 'tuner' | 'note-detector' | 'metronome' | 'duel'

// The Tuner is the plain URL, so it has no hash.
const HASH_MODES: readonly Mode[] = ['note-detector', 'metronome', 'duel']

// Browsers refuse history writes that come too fast: Chrome drops them, Safari throws. Held arrow
// keys choose 30 tabs a second, so the URL catches up at most this often.
const URL_WRITE_INTERVAL_MS = 1000

// replaceState fires no event, so choosing a tab has to tell subscribers itself.
const listeners = new Set<() => void>()

// A chosen tab that the URL doesn't show yet.
let unwritten: Mode | null = null
let writeTimer: ReturnType<typeof setTimeout> | undefined

function followUrl(): void {
  unwritten = null
  listeners.forEach((listener) => listener())
}

// Next's router ignores Back to an entry it has no state for, which is what a hash typed into the
// address bar makes: the URL would change and the page would not. A null replaceState adopts it.
function followHash(): void {
  if (window.history.state === null) window.history.replaceState(null, '', window.location.href)
  followUrl()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  window.addEventListener('hashchange', followHash)
  window.addEventListener('popstate', followUrl)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('hashchange', followHash)
    window.removeEventListener('popstate', followUrl)
    clearTimeout(writeTimer)
    writeTimer = undefined
    unwritten = null
  }
}

function toMode(name: string): Mode {
  return HASH_MODES.find((mode) => mode === name) ?? 'tuner'
}

const clientMode = (): Mode => unwritten ?? toMode(window.location.hash.slice(1))

// The page is prerendered without a URL; hydration starts here too, then reads the hash.
const serverMode = (): Mode => 'tuner'

function writeUrl(): void {
  writeTimer = undefined
  if (unwritten === null) return
  const { pathname, search } = window.location
  const hash = unwritten === 'tuner' ? '' : `#${unwritten}`
  // Replaces the entry without scrolling. It keeps the entry's own state, so that Next's router
  // can come Back to it and a navigation already under way is not cancelled. The router does not
  // learn the new URL, so a `router.refresh()` would go back to the tab the page opened with.
  window.history.replaceState(window.history.state, '', `${pathname}${search}${hash}`)
  unwritten = null
  writeTimer = setTimeout(writeUrl, URL_WRITE_INTERVAL_MS)
}

function selectTab(name: string): void {
  const mode = toMode(name)
  // One click reports its tab twice: when it is pressed and when it gets focus.
  if (mode === clientMode()) return
  unwritten = mode
  if (writeTimer === undefined) writeUrl()
  listeners.forEach((listener) => listener())
}

/** The selected tab, held in the URL hash so that links and Back can reach it. */
export function useHashTab(): readonly [Mode, (name: string) => void] {
  return [useSyncExternalStore(subscribe, clientMode, serverMode), selectTab]
}
