import type { Page } from '@playwright/test'

/** The text size set in the browser; unlike a style on <html>, it also moves em and rem queries. */
export async function setBrowserFontSize(page: Page, standard: number): Promise<void> {
  const client = await page.context().newCDPSession(page)
  await client.send('Page.setFontSizes', { fontSizes: { standard } })
}
