import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { TunerApp } from '@/app/_components/TunerApp'
import { ThemeToggle } from '@/components/ThemeToggle'

const NAME = { name: 'Toggle color theme' }
const mockSetTheme = vi.fn()
let mockResolvedTheme: string | undefined = 'dark'

vi.mock('next-themes', () => ({
  useTheme: () => ({
    resolvedTheme: mockResolvedTheme,
    setTheme: mockSetTheme,
  }),
}))

describe('ThemeToggle', () => {
  beforeEach(() => {
    mockSetTheme.mockClear()
    mockResolvedTheme = 'dark'
  })

  it('renders a named button with a 44px target on any pointer and a focus ring', () => {
    render(<ThemeToggle />)
    expect(screen.getByRole('button', NAME)).toHaveClass(
      'min-h-11',
      'min-w-11',
      'focus-visible:ring-2',
      'focus-visible:ring-ring',
    )
  })

  it.each([
    ['dark', 'light'],
    ['light', 'dark'],
  ])('switches from %s to %s on click', async (from, to) => {
    mockResolvedTheme = from
    const user = userEvent.setup()
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', NAME))
    expect(mockSetTheme).toHaveBeenCalledWith(to)
  })

  it('says what a press does in a tooltip on keyboard focus', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    await user.tab()
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Switch to light theme')
  })

  it('hydrates server markup that did not know the theme', async () => {
    mockResolvedTheme = undefined
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(<ThemeToggle />)
    expect(container.querySelector('button')).toHaveAccessibleName(NAME.name)

    mockResolvedTheme = 'dark'
    const onRecoverableError = vi.fn()
    const root = await act(async () =>
      hydrateRoot(container, <ThemeToggle />, { onRecoverableError }),
    )
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(container.querySelector('svg')).toBeInTheDocument()

    act(() => root.unmount())
    container.remove()
  })

  it('toggles the theme from the app header', async () => {
    const user = userEvent.setup()
    render(<TunerApp />)
    await user.click(screen.getByRole('button', NAME))
    expect(mockSetTheme).toHaveBeenCalledWith('light')
  })
})
