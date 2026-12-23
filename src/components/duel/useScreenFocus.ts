'use client'

import { useEffect, useRef, type RefObject } from 'react'

// Leaves room for the focus ring.
const HEADING_GAP_PX = 8

/** focus() treats a heading behind the sticky header as on screen, and does not scroll to it. */
function scrollClearOfHeader(heading: HTMLElement): void {
  const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
  const covered = headerBottom - heading.getBoundingClientRect().top
  if (covered > 0) window.scrollBy(0, -(covered + HEADING_GAP_PX))
}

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
    containerRef.current?.querySelectorAll('h1').forEach((heading) => {
      heading.focus()
      scrollClearOfHeader(heading)
    })
  }, [screen])

  return containerRef
}
