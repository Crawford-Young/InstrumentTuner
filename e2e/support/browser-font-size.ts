import type { Page } from '@playwright/test'

export const DEFAULT_FONT_PX = 16

/** Setting any other size needs Chromium's DevTools protocol. */
export const fontSizeTag = (px: number): string[] => (px === DEFAULT_FONT_PX ? [] : ['@devtools'])

/**
 * The text size set in the browser; unlike a style on <html>, it also moves em and rem queries.
 * Tests that use it carry `fontSizeTag`, or @devtools when they never use the default size.
 */
export async function setBrowserFontSize(page: Page, standard: number): Promise<void> {
  if (standard === DEFAULT_FONT_PX) return
  const client = await page.context().newCDPSession(page)
  await client.send('Page.setFontSizes', { fontSizes: { standard } })
}
