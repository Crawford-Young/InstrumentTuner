'use client'

import { useTheme } from 'next-themes'
import { ThemeToggle as LibraryThemeToggle } from '@/lib/ui'

// The library's toggle wired to next-themes. It is 44px only on touch screens, so min-h-11 and
// min-w-11 hold that size under a mouse too.
export function ThemeToggle(): React.ReactNode {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <LibraryThemeToggle
      theme={resolvedTheme}
      onThemeChange={setTheme}
      aria-label="Toggle color theme"
      className="min-h-11 min-w-11 rounded-md text-muted-foreground hover:text-foreground"
    />
  )
}
