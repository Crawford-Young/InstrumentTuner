import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/ThemeToggle'
import { TooltipProvider } from '@/lib/ui'

const mockSetTheme = vi.fn()
let mockResolvedTheme: string | undefined = 'dark'

vi.mock('next-themes', () => ({
  useTheme: () => ({
    resolvedTheme: mockResolvedTheme,
    setTheme: mockSetTheme,
  }),
}))

function renderToggle() {
  return render(
    <TooltipProvider>
      <ThemeToggle />
    </TooltipProvider>,
  )
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    mockSetTheme.mockClear()
    mockResolvedTheme = 'dark'
  })

  it('renders an accessible button with 44px touch target classes', () => {
    renderToggle()
    const button = screen.getByRole('button', { name: 'Toggle color theme' })
    expect(button).toBeInTheDocument()
    expect(button.className).toContain('min-h-11')
    expect(button.className).toContain('min-w-11')
    expect(button.className).toContain('focus-visible:ring-2')
  })

  it('switches from dark to light on click', async () => {
    mockResolvedTheme = 'dark'
    const user = userEvent.setup()
    renderToggle()
    await user.click(screen.getByRole('button', { name: 'Toggle color theme' }))
    expect(mockSetTheme).toHaveBeenCalledWith('light')
  })

  it('switches from light to dark on click', async () => {
    mockResolvedTheme = 'light'
    const user = userEvent.setup()
    renderToggle()
    await user.click(screen.getByRole('button', { name: 'Toggle color theme' }))
    expect(mockSetTheme).toHaveBeenCalledWith('dark')
  })

  it('shows sun icon in dark mode and moon icon in light mode', () => {
    mockResolvedTheme = 'dark'
    const { container, rerender } = renderToggle()
    expect(container.querySelector('svg circle')).toBeInTheDocument()

    mockResolvedTheme = 'light'
    rerender(
      <TooltipProvider>
        <ThemeToggle />
      </TooltipProvider>,
    )
    expect(container.querySelector('svg circle')).not.toBeInTheDocument()
    expect(container.querySelector('svg path')).toBeInTheDocument()
  })
})
