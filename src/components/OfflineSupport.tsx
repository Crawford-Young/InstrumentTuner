'use client'

import { useEffect } from 'react'

const WORKER_URL = '/sw.js'

async function registerWorker(): Promise<void> {
  try {
    // 'none': the browser never takes the script from its HTTP cache, or the switch at the top
    // of public/sw.js would come late.
    await navigator.serviceWorker.register(WORKER_URL, { updateViaCache: 'none' })
  } catch {
    // An old browser, a private window or blocked storage: the site works as before, online.
  }
}

/** Starts the worker that lets the tools open without a connection. Shows nothing. */
export function OfflineSupport(): null {
  useEffect(() => {
    // The files of a development build have no hashes, so stored ones would hide changes.
    if (process.env.NODE_ENV !== 'production') return
    if (document.readyState === 'complete') {
      void registerWorker()
      return
    }
    // The worker downloads the page's files again, so the page goes first.
    window.addEventListener('load', registerWorker, { once: true })
    return () => window.removeEventListener('load', registerWorker)
  }, [])

  return null
}
