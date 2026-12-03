import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import NotFound, { metadata } from '@/app/not-found'

describe('not-found page', () => {
  it('clears the inherited canonical and og:url', () => {
    expect(metadata.alternates?.canonical).toBeNull()
    expect(metadata.openGraph).toBeNull()
  })

  it('offers a way back to the tuner and the guides', () => {
    render(<NotFound />)
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the tuner' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Browse the guides' })).toHaveAttribute(
      'href',
      '/guides',
    )
  })
})
