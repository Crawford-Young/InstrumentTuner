import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HealthBar } from '@/components/duel/HealthBar'
import { STARTING_HP } from '@/lib/duel/types'

describe('HealthBar', () => {
  it('renders player label and hp value', () => {
    render(<HealthBar label="P1" hp={STARTING_HP} maxHp={STARTING_HP} />)
    expect(screen.getByText('P1')).toBeInTheDocument()
    expect(screen.getByText(String(STARTING_HP))).toBeInTheDocument()
  })

  it.each([
    { hp: 160, empty: '-0%' },
    { hp: 40, empty: '-75%' },
    { hp: 0, empty: '-100%' },
  ])('leaves $empty of the bar empty at $hp of 160 hp', ({ hp, empty }) => {
    render(<HealthBar label="P2" hp={hp} maxHp={160} />)
    expect(screen.getByRole('progressbar').firstElementChild).toHaveStyle({
      transform: `translateX(${empty})`,
    })
  })

  it('tells screen readers whose health it is and the hp', () => {
    render(<HealthBar label="P1" hp={40} maxHp={160} />)
    const bar = screen.getByRole('progressbar', { name: 'P1 health' })
    expect(bar).toHaveAttribute('aria-valuenow', '40')
    expect(bar).toHaveAttribute('aria-valuemax', '160')
    expect(bar).toHaveAttribute('aria-valuetext', '40 of 160')
  })
})
