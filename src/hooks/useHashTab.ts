import { useSyncExternalStore } from 'react'

export type Mode = 'tuner' | 'note-detector' | 'metronome' | 'duel'

// The Tuner is the plain URL, so it has no hash.
const HASH_MODES: readonly Mode[] = ['note-detector', 'metronome', 'duel']

// replaceState fires no event, so choosing a tab has to tell subscribers itself.
const listeners = new Set<() => void>()

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  window.addEventListener('hashchange', onChange)
  window.addEventListener('popstate', onChange)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('hashchange', onChange)
    window.removeEventListener('popstate', onChange)
  }
}

function toMode(name: string): Mode {
  return HASH_MODES.find((mode) => mode === name) ?? 'tuner'
}

const clientMode = (): Mode => toMode(window.location.hash.slice(1))

// The page is prerendered without a URL; hydration starts here too, then reads the hash.
const serverMode = (): Mode => 'tuner'

function selectTab(name: string): void {
  const mode = toMode(name)
  const { pathname, search } = window.location
  const hash = mode === 'tuner' ? '' : `#${mode}`
  // Replaces the entry without scrolling. The state must be null for Next's router to
  // take the new URL as its own: https://nextjs.org/docs/app/getting-started/linking-and-navigating
  window.history.replaceState(null, '', `${pathname}${search}${hash}`)
  listeners.forEach((listener) => listener())
}

/** The selected tab, held in the URL hash so that links and Back can reach it. */
export function useHashTab(): readonly [Mode, (name: string) => void] {
  return [useSyncExternalStore(subscribe, clientMode, serverMode), selectTab]
}
