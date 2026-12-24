'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { focusInView } from '@/lib/focus-in-view'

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
    // Each screen has exactly one.
    containerRef.current?.querySelectorAll('h1').forEach(focusInView)
  }, [screen])

  return containerRef
}
