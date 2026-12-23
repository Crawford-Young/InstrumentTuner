'use client'

import { useEffect, useRef, type RefObject } from 'react'

/**
 * Moves focus to the heading of a new screen, which also announces it. Changing screen unmounts
 * the pressed button, and focus would otherwise fall back to <body>. The first screen is left
 * alone, so opening the tab does not steal focus.
 */
export function useScreenFocus(screen: string | boolean): RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement>(null)
  const shownRef = useRef(screen)

  useEffect(() => {
    if (shownRef.current === screen) return
    shownRef.current = screen
    containerRef.current?.querySelector('h1')?.focus()
  }, [screen])

  return containerRef
}
