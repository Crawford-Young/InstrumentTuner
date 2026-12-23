import type { Locator } from '@playwright/test'

/** Longer than a new Duel screen ignores presses for. */
export const LOOK_MS = 700

/** Looks at the screen first, as a player does, then presses the button on it. */
export async function press(button: Locator, how: 'click' | 'tap' = 'click'): Promise<void> {
  await button.waitFor()
  await button.page().waitForTimeout(LOOK_MS)
  await button[how]()
}
