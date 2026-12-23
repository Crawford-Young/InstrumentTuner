import type { Page } from '@playwright/test'

const LONGEST_NAME = 'Half step down'

/**
 * A slow first visit keeps the system font, which can be wider than Geist: DejaVu Sans sets the
 * longest tuning name 105px wide, Geist 97px. Letter spacing stretches the page's font until that
 * name is `width` px wide, so a test needs no font installed.
 */
export async function stretchFont(page: Page, width: number): Promise<void> {
  await page.getByRole('combobox', { name: 'Instrument' }).evaluate(
    async (trigger, { name, width }) => {
      // Measured before the page's own font arrives, the stretch would be too much for it.
      await document.fonts.ready
      const probe = trigger.appendChild(document.createElement('span'))
      probe.style.cssText = 'position: absolute; white-space: nowrap'
      probe.textContent = name
      const spare = width - probe.getBoundingClientRect().width
      probe.remove()
      document.documentElement.style.letterSpacing = `${spare / name.length}px`
    },
    { name: LONGEST_NAME, width },
  )
}
