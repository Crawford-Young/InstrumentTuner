import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TurnWithMatch } from '@/test/duel'

describe('DuelTurn', () => {
  it('shows privacy gate first, hides the challenge', () => {
    render(<TurnWithMatch player="P1" mode="tap" target={120} onSubmit={vi.fn()} />)
    expect(screen.getByText(/P1's turn/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ready/i })).toBeInTheDocument()
    expect(screen.queryByText('120')).not.toBeInTheDocument()
  })

  it('tap mode: reveals target after Ready and shows it', async () => {
    render(<TurnWithMatch player="P1" mode="tap" target={132} onSubmit={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    expect(screen.getByText('132')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /tap/i })).toBeInTheDocument()
  })

  it('guess mode: after Ready shows listen + slider, not the target number', async () => {
    render(<TurnWithMatch player="P2" mode="guess" target={150} onSubmit={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    expect(screen.getByRole('button', { name: /listen/i })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: /your guess/i })).toBeInTheDocument()
    expect(screen.queryByText('150')).not.toBeInTheDocument()
  })

  it('guess mode: submit sends the slider value', async () => {
    const onSubmit = vi.fn()
    render(<TurnWithMatch player="P1" mode="guess" target={150} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    const slider = screen.getByRole('slider', { name: /your guess/i })
    fireEvent.change(slider, { target: { value: '128' } })
    await userEvent.click(screen.getByRole('button', { name: /submit/i }))
    expect(onSubmit).toHaveBeenCalledWith(128)
  })

  it('tap mode: shows the tap count and hands the click event straight to tap', async () => {
    const tap = vi.fn()
    render(
      <TurnWithMatch
        player="P1"
        mode="tap"
        target={120}
        onSubmit={vi.fn()}
        useTapTempoImpl={() => ({ tapCount: 2, tap, reset: vi.fn() })}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    expect(screen.getByText('2/4 taps')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /tap/i }))
    expect(tap).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'click' }))
  })

  it('guess mode: Listen button calls playback.play, shows replay countdown, then disables', async () => {
    const play = vi.fn()
    const fakeUseTempoPlayback = () => ({ play })
    render(
      <TurnWithMatch
        player="P1"
        mode="guess"
        target={150}
        onSubmit={vi.fn()}
        useTempoPlaybackImpl={fakeUseTempoPlayback}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))

    // First click: spy called with correct args, label updates to "(1 left)"
    await userEvent.click(screen.getByRole('button', { name: /listen/i }))
    expect(play).toHaveBeenCalledWith(150, 8)
    expect(screen.getByRole('button', { name: /1 left/i })).toBeInTheDocument()

    // Second click: replaysLeft reaches 0, button becomes disabled
    await userEvent.click(screen.getByRole('button', { name: /1 left/i }))
    expect(screen.getByRole('button', { name: /listen/i })).toBeDisabled()
  })
})
