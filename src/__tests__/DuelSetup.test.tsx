import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DuelSetup } from '@/components/duel/DuelSetup'
import { press, setUpDuel } from '@/test/duel'

setUpDuel()

describe('DuelSetup', () => {
  it('defaults to tap mode and starts with it', async () => {
    const onStart = vi.fn()
    render(<DuelSetup onStart={onStart} />)
    await press(/start match/i)
    expect(onStart).toHaveBeenCalledWith('tap')
  })

  it('selecting guess mode starts with guess', async () => {
    const onStart = vi.fn()
    render(<DuelSetup onStart={onStart} />)
    await press(/guess the bpm/i)
    await press(/start match/i)
    expect(onStart).toHaveBeenCalledWith('guess')
  })

  it('marks the selected mode pressed with ring-only accent styling', async () => {
    render(<DuelSetup onStart={vi.fn()} />)
    const guess = screen.getByRole('button', { name: /guess the bpm/i })
    await userEvent.click(guess)
    expect(guess).toHaveAttribute('aria-pressed', 'true')
    expect(guess.className).toContain('border-accent')
    expect(guess.className).toContain('bg-accent-subtle')
    expect(screen.getByRole('button', { name: 'Start match' })).toBeInTheDocument()
  })
})
