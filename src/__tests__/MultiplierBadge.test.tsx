import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ACCENT_TEXT } from '@/lib/accent-text'
import { MultiplierBadge } from '@/components/duel/MultiplierBadge'

describe('MultiplierBadge', () => {
  it('renders x{multiplier}', () => {
    render(<MultiplierBadge multiplier={3} />)
    expect(screen.getByText('×3')).toBeInTheDocument()
  })

  it('is dimmed at x1 (no advantage yet)', () => {
    render(<MultiplierBadge multiplier={1} />)
    expect(screen.getByText('×1')).toHaveClass('text-muted-foreground')
  })

  it('is highlighted above x1', () => {
    render(<MultiplierBadge multiplier={2} />)
    expect(screen.getByText('×2')).toHaveClass('text-emerald-700', 'dark:text-accent', ACCENT_TEXT)
  })
})
