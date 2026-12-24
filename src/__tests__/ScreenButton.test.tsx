import { describe, it, expect, vi } from 'vitest'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { ScreenButton } from '@/components/duel/ScreenButton'
import { setUpDuel } from '@/test/duel'

setUpDuel()

const SCREEN_SHOWN_AT_MS = 1000

function renderButton(): { readonly onClick: () => void; readonly button: HTMLElement } {
  vi.advanceTimersByTime(SCREEN_SHOWN_AT_MS)
  const onClick = vi.fn()
  render(<ScreenButton onClick={onClick}>Ready</ScreenButton>)
  return { onClick, button: screen.getByRole('button', { name: 'Ready' }) }
}

function pressAt(button: HTMLElement, timeStamp: number): void {
  const click = createEvent.click(button)
  Object.defineProperty(click, 'timeStamp', { value: timeStamp })
  fireEvent(button, click)
}

describe('ScreenButton', () => {
  it.each([
    ['made before the screen was there, but handled after', -50],
    ['of a double tap', 120],
    ['on the next beat at 120 BPM', 500],
  ])('ignores a press %s', (_name, afterMs) => {
    const { onClick, button } = renderButton()
    pressAt(button, SCREEN_SHOWN_AT_MS + afterMs)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('takes the first press after the pause, whatever came before', () => {
    const { onClick, button } = renderButton()
    pressAt(button, SCREEN_SHOWN_AT_MS + 120)
    pressAt(button, SCREEN_SHOWN_AT_MS + 500)
    pressAt(button, SCREEN_SHOWN_AT_MS + 700)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('hands over the event, which says when the press was made', () => {
    const { onClick, button } = renderButton()
    pressAt(button, SCREEN_SHOWN_AT_MS + 700)
    expect(onClick).toHaveBeenCalledWith(
      expect.objectContaining({ timeStamp: SCREEN_SHOWN_AT_MS + 700 }),
    )
  })

  it('does not look or sound unavailable during the pause', () => {
    const { button } = renderButton()
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-disabled')
  })

  it('passes the rest on to the button', () => {
    render(
      <ScreenButton disabled className="w-40" onClick={vi.fn()}>
        Listen
      </ScreenButton>,
    )
    expect(screen.getByRole('button', { name: 'Listen' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Listen' })).toHaveClass('w-40')
  })
})
