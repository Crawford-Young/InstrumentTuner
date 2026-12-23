import { Geist, Geist_Mono } from 'next/font/google'

// Shared by the root layout and global-error, so the two can't drift apart.
//
// `optional` keeps a page that didn't get the web font in time on the system font, so nothing
// shifts while it is read. A font that arrives later is first used at the next page load, or when
// the layout changes, such as turning a phone. The metric-adjusted stand-in (a local Arial) is off
// so that such a visit is set in the plain system font, and `fallback` puts a generic family
// behind the web font.
export const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'optional',
  fallback: ['system-ui', 'sans-serif'],
  adjustFontFallback: false,
})

export const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'optional',
  fallback: ['ui-monospace', 'monospace'],
  adjustFontFallback: false,
})
