import { Geist, Geist_Mono } from 'next/font/google'

// Shared by the root layout and global-error, so the two can't drift apart.
//
// `optional` never swaps after the first paint: a visit that doesn't get the web font in time
// keeps the system font, and nothing shifts. The metric-adjusted stand-in (a local Arial) is
// off so that such a visit is set in the plain system font, and `fallback` puts a generic
// family behind the web font.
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
