import { test, expect } from '@playwright/test'

// Inactive pill tabs sit on bg-muted. In the light theme the muted-foreground
// token there read 4.39:1, under WCAG AA (#40). Both themes are seeded
// explicitly so neither side relies on the app default.
const WCAG_AA_TEXT = 4.5
const THEMES = ['light', 'dark'] as const

for (const theme of THEMES) {
  test(`inactive tab labels meet AA contrast in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(new RegExp(theme))

    const ratios = await page.locator('[role="tab"][data-state="inactive"]').evaluateAll((tabs) => {
      // Resolve any CSS colour (rgb, lab, oklch) to sRGB through a canvas pixel.
      const ctx = document.createElement('canvas').getContext('2d')!
      const rgb = (css: string): number[] => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = css
        ctx.fillRect(0, 0, 1, 1)
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
      }
      const luminance = (c: number[]): number => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const background = (el: Element): string => {
        for (let node: Element | null = el; node; node = node.parentElement) {
          const bg = getComputedStyle(node).backgroundColor
          if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
        }
        return 'white'
      }
      return tabs.map((tab) => {
        const fg = luminance(rgb(getComputedStyle(tab).color))
        const bg = luminance(rgb(background(tab)))
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
      })
    })

    expect(ratios.length).toBeGreaterThan(0)
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_TEXT)
  })
}
