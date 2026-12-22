import { test, expect } from '@playwright/test'
import { axeSource } from './support/axe-source.mjs'

interface AxeViolation {
  readonly id: string
  readonly nodes: readonly { readonly target: readonly string[] }[]
}

interface AxeWindow {
  readonly axe: {
    run(context: Document, options: object): Promise<{ violations: AxeViolation[] }>
  }
}

const AXE = axeSource()
const THEMES = ['light', 'dark'] as const
const TABS = ['Tuner', 'Note Detector', 'Metronome'] as const

for (const theme of THEMES) {
  for (const tab of TABS) {
    test(`${tab} tab has no axe violations in the ${theme} theme`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
      await page.goto('/')
      await expect(page.locator('html')).toHaveClass(new RegExp(theme))
      await page.getByRole('tab', { name: tab }).click()
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('data-state', 'active')

      await page.addScriptTag({ content: AXE })
      const violations = await page.evaluate(async () => {
        const { axe } = window as unknown as AxeWindow
        const result = await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        })
        return result.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map((node) => node.target.join(' ')),
        }))
      })
      expect(violations).toEqual([])
    })
  }
}
