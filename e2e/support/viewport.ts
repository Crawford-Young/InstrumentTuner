import { type Page } from '@playwright/test'

/**
 * Resizes the window. On an emulated phone a page without a viewport tag is laid out 980px wide,
 * and Playwright's Firefox then waits forever for the size it asked for. The blank page a test
 * starts on is such a page, so it gets the tag first.
 */
export async function resizeTo(
  page: Page,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  if (page.url() === 'about:blank') {
    await page.setContent('<meta name="viewport" content="width=device-width">')
  }
  await page.setViewportSize(size)
}
