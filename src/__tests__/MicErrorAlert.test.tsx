import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MicErrorAlert } from '@/components/MicErrorAlert'

describe('MicErrorAlert', () => {
  it('renders denied message with underlined Retry button and calls onRetry', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<MicErrorAlert error="denied" onRetry={onRetry} />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Microphone access denied.')
    const retry = screen.getByRole('button', { name: 'Retry' })
    expect(retry.className).toContain('underline')

    await user.click(retry)
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('renders no-input message with Retry', () => {
    render(<MicErrorAlert error="no-input" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/no microphone found/i)
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('renders busy message with Retry', () => {
    render(<MicErrorAlert error="busy" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/busy in another app/i)
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('renders suspended message with Retry', () => {
    render(<MicErrorAlert error="suspended" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not start/i)
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('says that a silent microphone may be muted, with nothing to retry', () => {
    render(<MicErrorAlert error="silent" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/no sound from the microphone/i)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('renders unsupported message without Retry button', () => {
    render(<MicErrorAlert error="unsupported" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/not supported/i)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })
})
