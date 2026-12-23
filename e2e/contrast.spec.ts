import { test, expect, type Page } from '@playwright/test'

// Inactive pill tabs sit on bg-muted. In the light theme the muted-foreground
// token there read 4.39:1, under WCAG AA (#40). Both themes are seeded
// explicitly so neither side relies on the app default.
const WCAG_AA_TEXT = 4.5
const WCAG_AA_GRAPHICS = 3
const THEMES = ['light', 'dark'] as const

// Self-contained (serialised into the page): contrast ratio of each element's
// text colour (or a shape's fill) against its nearest painted ancestor background.
const measureContrast = (
  els: Element[],
  property: 'color' | 'backgroundColor' = 'color',
): number[] => {
  // Resolve any CSS colour (rgb, lab, oklch) to sRGB through a canvas pixel.
  const ctx = document.createElement('canvas').getContext('2d')!
  const rgba = (css: string): number[] => {
    // An unparseable colour leaves fillStyle untouched, so two different sentinels
    // surviving means the canvas rejected it. Measuring the sentinel would be silent.
    const parsed = ['#010203', '#040506'].map((sentinel) => {
      ctx.fillStyle = sentinel
      ctx.fillStyle = css
      return ctx.fillStyle
    })
    if (parsed[0] !== parsed[1]) throw new Error(`Unparseable colour: "${css}"`)
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  }
  const luminance = (c: number[]): number => {
    const [r, g, b] = c.map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const over = ([r, g, b, a]: number[], under: number[]): number[] => {
    const alpha = a / 255
    return [r, g, b].map((v, i) => v * alpha + under[i] * (1 - alpha))
  }
  // Composite every painted ancestor layer (translucent tints like bg-destructive/10
  // included) over white, from the root down.
  const background = (el: Element): number[] => {
    const layers: number[][] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      layers.push(rgba(getComputedStyle(node).backgroundColor))
    }
    return layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255])
  }
  return els.map((el) => {
    // A shape's own colour is its background, so compare that with what is behind it.
    const behind = background(property === 'color' ? el : el.parentElement!)
    const fg = luminance(over(rgba(getComputedStyle(el)[property]), behind))
    const bg = luminance(behind)
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  })
}

test.describe('measureContrast', () => {
  const measure = async (page: Page, style: string): Promise<number[]> => {
    await page.setContent(`<div style="background:#000"><p style="${style}">text</p></div>`)
    return page.locator('p').evaluateAll(measureContrast)
  }

  test('blends translucent backgrounds and text over what is behind them', async ({ page }) => {
    // Half white over black is rgb(128,128,128); black text on it is 5.3:1.
    const [background] = await measure(page, 'color:#000;background:rgb(255 255 255 / 0.5)')
    expect(background).toBeCloseTo(5.32, 1)
    // Half white text over black reads as that same grey: 5.3:1, not 21:1.
    const [text] = await measure(page, 'color:rgb(255 255 255 / 0.5)')
    expect(text).toBeCloseTo(5.32, 1)
  })

  test('throws on a colour the canvas cannot parse', async ({ page }) => {
    await page.setContent('<p>text</p>')
    await page.evaluate(() => {
      window.getComputedStyle = () =>
        ({ color: 'not-a-colour', backgroundColor: 'rgb(0, 0, 0)' }) as CSSStyleDeclaration
    })
    await expect(page.locator('p').evaluateAll(measureContrast)).rejects.toThrow(
      'Unparseable colour: "not-a-colour"',
    )
  })
})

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

// Duel's health bar: the light fill read 2.31:1 on its track, and with high contrast
// colours on, the fill and the track were the same colour.
for (const theme of THEMES) {
  for (const forcedColors of ['none', 'active'] as const) {
    test(`Duel health stands out, ${theme} theme, forced colours ${forcedColors}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme, forcedColors })
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
      await page.goto('/')
      await page.getByRole('tab', { name: 'Duel' }).click()
      await page.getByRole('button', { name: /start match/i }).click()
      await page.getByRole('button', { name: /ready/i }).click()

      const fills = page.getByRole('progressbar').locator('> *')
      await expect(fills).toHaveCount(2)
      if (forcedColors === 'none') {
        const ratios = await fills.evaluateAll(measureContrast, 'backgroundColor' as const)
        for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_GRAPHICS)
        return
      }
      // The palette is then the visitor's own (Firefox's default Highlight on Canvas is only
      // 2.94:1), so what counts is that the fill and the track are that contrasting pair.
      const painted = await fills.evaluateAll((els) => {
        const probe = document.body.appendChild(document.createElement('div'))
        probe.style.setProperty('forced-color-adjust', 'none')
        const system = (name: string): string => {
          probe.style.backgroundColor = name
          return getComputedStyle(probe).backgroundColor
        }
        const [highlight, canvas] = [system('Highlight'), system('Canvas')]
        return els.map((fill) => ({
          pairDiffers: highlight !== canvas,
          fillIsHighlight: getComputedStyle(fill).backgroundColor === highlight,
          trackIsCanvas: getComputedStyle(fill.parentElement!).backgroundColor === canvas,
        }))
      })
      for (const colours of painted) {
        expect(colours).toEqual({ pairDiffers: true, fillIsHighlight: true, trackIsCanvas: true })
      }
    })
  }
}

// The microphone-denied alert (#51): destructive Alert body text read 4.13:1 and
// the Retry link 2.17:1 in light. The denial is forced via getUserMedia.
// The alert itself colours with the library's `destructive-text` token
// (@crawfordyoung/ui 0.36+), which reaches the build through tailwind.config.ts.
// Without it the class is silently dropped and the alert inherits the page
// foreground instead.
const DESTRUCTIVE_TEXT = { light: 'rgb(185, 28, 28)', dark: 'rgb(248, 113, 113)' } as const
for (const theme of THEMES) {
  test(`mic-denied alert text and Retry link meet AA contrast in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('theme', t)
      MediaDevices.prototype.getUserMedia = () =>
        Promise.reject(new DOMException('denied', 'NotAllowedError'))
    }, theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(new RegExp(theme))
    await page.getByRole('button', { name: 'Start microphone' }).click()

    // The error is shared state, so the Note Detector tab renders its own copy
    // of the alert (#55): measure both, and require Retry underlined at rest so
    // it does not stand apart by hue alone (WCAG 1.4.1).
    for (const tab of ['Tuner', 'Note Detector']) {
      await page.getByRole('tab', { name: tab }).click()
      const alert = page.getByRole('alert').filter({ hasText: 'Microphone access denied.' })
      await expect(alert).toBeVisible()
      await expect(alert).toHaveCSS('color', DESTRUCTIVE_TEXT[theme])
      const ratios = await alert.locator('p, button').evaluateAll(measureContrast)
      expect(ratios).toHaveLength(2)
      for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_TEXT)
      await expect(alert.getByRole('button', { name: 'Retry' })).toHaveCSS(
        'text-decoration-line',
        'underline',
      )
    }
  })
}
