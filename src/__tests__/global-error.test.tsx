import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('next/font/google', () => ({
  Geist: () => ({ variable: '--font-sans' }),
  Geist_Mono: () => ({ variable: '--font-mono' }),
}))

import GlobalError from '@/app/global-error'

function makeError(): Error & { digest?: string } {
  return Object.assign(new Error('boom'), { digest: 'abc123' })
}

describe('GlobalError', () => {
  it('renders fallback with home link, digest, and theme tokens without forced dark class', () => {
    render(<GlobalError error={makeError()} reset={() => {}} />)
    expect(document.documentElement.className).not.toContain('dark')
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
    expect(screen.getByText('Ref: abc123')).toBeInTheDocument()
  })

  it('invokes reset on retry click', () => {
    const reset = vi.fn()
    render(<GlobalError error={makeError()} reset={reset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reset).toHaveBeenCalledOnce()
  })
})
