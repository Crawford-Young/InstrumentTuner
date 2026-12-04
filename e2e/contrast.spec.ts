import { test, expect } from '@playwright/test'

// Inactive pill tabs sit on bg-muted. In the light theme the muted-foreground
// token there read 4.39:1, under WCAG AA (#40). Both themes are seeded
// explicitly so neither side relies on the app default.
const WCAG_AA_TEXT = 4.5
const THEMES = ['light', 'dark'] as const

// Self-contained (serialised into the page): contrast ratio of each element's
// text colour against its nearest painted ancestor background.
const measureContrast = (els: Element[]): number[] => {
  // Resolve any CSS colour (rgb, lab, oklch) to sRGB through a canvas pixel.
  const ctx = document.createElement('canvas').getContext('2d')!
  const rgba = (css: string): number[] => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  }
  const rgb = (css: string): number[] => rgba(css).slice(0, 3)
  const luminance = (c: number[]): number => {
    const [r, g, b] = c.map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  // Composite every painted ancestor layer (translucent tints like bg-destructive/10
  // included) over white, from the root down.
  const background = (el: Element): number[] => {
    const layers: number[][] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      layers.push(rgba(getComputedStyle(node).backgroundColor))
    }
    return layers.reduceRight(
      (under, [r, g, b, a]) => {
        const alpha = a / 255
        return [r, g, b].map((v, i) => v * alpha + under[i] * (1 - alpha))
      },
      [255, 255, 255],
    )
  }
  return els.map((tab) => {
    const fg = luminance(rgb(getComputedStyle(tab).color))
    const bg = luminance(background(tab))
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  })
}

for (const theme of THEMES) {
  test(`inactive tab labels meet AA contrast in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(new RegExp(theme))

    const ratios = await page
      .locator('[role="tab"][data-state="inactive"]')
      .evaluateAll(measureContrast)

    expect(ratios.length).toBeGreaterThan(0)
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_TEXT)
  })
}

// The microphone-denied alert (#51): destructive Alert body text read 4.13:1 and
// the Retry link 2.17:1 in light. The denial is forced via getUserMedia.
for (const theme of THEMES) {
  test(`mic-denied alert text and Retry link meet AA contrast in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('theme', t)
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('denied', 'NotAllowedError'))
    }, theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(new RegExp(theme))
    await page.getByRole('button', { name: 'Start microphone' }).click()

    const alert = page.getByRole('alert').filter({ hasText: 'Microphone access denied.' })
    await expect(alert).toBeVisible()
    const ratios = await alert.locator('p, button').evaluateAll(measureContrast)
    expect(ratios).toHaveLength(2)
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_TEXT)
  })
}

// The shared destructive Alert colours itself with the `destructive-text` token
// (@crawfordyoung/ui 0.36+). The local Tailwind config mirrors the library's
// colours, so a token missing there silently drops the class and the alert
// inherits the page foreground instead.
const DESTRUCTIVE_TEXT = { light: 'rgb(185, 28, 28)', dark: 'rgb(220, 38, 38)' } as const
for (const theme of THEMES) {
  test(`mic-denied alert takes the destructive tone colour in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('theme', t)
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('denied', 'NotAllowedError'))
    }, theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(new RegExp(theme))
    await page.getByRole('button', { name: 'Start microphone' }).click()

    const alert = page.getByRole('alert').filter({ hasText: 'Microphone access denied.' })
    await expect(alert).toHaveCSS('color', DESTRUCTIVE_TEXT[theme])
  })
}
