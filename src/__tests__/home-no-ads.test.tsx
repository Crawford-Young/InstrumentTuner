import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import Home from '@/app/page'

vi.mock('@/components/AdBanner', () => ({
  AdBanner: () => <div data-testid="ad-banner" />,
}))

describe('tuner homepage', () => {
  it('renders no ad unit — the intro is under the 500-word ad floor', () => {
    const { queryByTestId } = render(<Home />)
    expect(queryByTestId('ad-banner')).toBeNull()
  })

  // The intro is the homepage's publisher content for AdSense review; removing
  // it puts the bare-tool page back.
  it('renders the publisher intro below the tool', () => {
    const { getByRole } = render(<Home />)
    expect(getByRole('region', { name: /tuner, metronome and tempo game/i })).toBeInTheDocument()
  })
})
