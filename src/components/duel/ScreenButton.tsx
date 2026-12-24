'use client'

import { useEffect, useRef, type MouseEvent, type ReactElement } from 'react'
import { Button, type ButtonProps } from '@/lib/ui'

// Longer than a double click (up to 500 ms) and than one tap too many at 120 BPM, the middle of
// the tempo range; shorter than it takes to read a new screen and reach for its button.
const NEW_SCREEN_PAUSE_MS = 600

export interface ScreenButtonProps extends Omit<ButtonProps, 'onClick' | 'onMouseDown'> {
  readonly onClick: (event: MouseEvent) => void
}

/**
 * A button that ignores presses until its screen has been up for a moment. Each Duel screen has
 * one where the last screen had its own, so a press too many there would skip the new screen, or
 * count as the first tap of a tempo.
 * It is not `disabled` meanwhile: that would flicker, and be read out as "unavailable".
 */
export function ScreenButton({ onClick, ...props }: ScreenButtonProps): ReactElement {
  const shownAtRef = useRef(Infinity)

  useEffect(() => {
    shownAtRef.current = performance.now()
  }, [])

  // By when the press was made, not handled: a slow device may get to it late.
  const isTooSoon = (event: MouseEvent): boolean =>
    event.timeStamp - shownAtRef.current < NEW_SCREEN_PAUSE_MS

  return (
    <Button
      {...props}
      onMouseDown={(event) => {
        // Leaves focus on the new screen's heading.
        if (isTooSoon(event)) event.preventDefault()
      }}
      onClick={(event) => {
        if (!isTooSoon(event)) onClick(event)
      }}
    />
  )
}
