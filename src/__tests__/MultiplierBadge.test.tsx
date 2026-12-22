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
    expect(screen.getByText('×1').className).toContain('text-muted-foreground')
  })

  it('is highlighted above x1', () => {
    render(<MultiplierBadge multiplier={2} />)
    const { className } = screen.getByText('×2')
    expect(className).toContain('text-emerald-700')
    expect(className).toContain('dark:text-accent')
    expect(className).toContain(ACCENT_TEXT)
  })
})
