import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { Analytics } from '@vercel/analytics/next'
import { ADSENSE_PUBLISHER_ID } from '@/lib/adsense'
import { SITE_URL } from '@/lib/site-routes'
import './globals.css'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

// metadataBase alone emits nothing — it only resolves relative urls inside other
// metadata fields, so the openGraph block is what actually advertises og:url.
// Don't remove it as redundant; before it landed this host served no canonical
// metadata at all. No `images` key: opengraph-image.png beside this file supplies
// it. A route with its own openGraph replaces this block, image included, so it
// passes on the parent's images.
export const metadata: Metadata = {
  title: 'Instrument Tuner',
  description: 'Real-time chromatic instrument tuner',
  metadataBase: new URL(SITE_URL),
  // Each route overrides this with its own path; the homepage keeps '/', and
  // not-found.tsx clears it so a 404 never points at the homepage.
  alternates: { canonical: '/' },
  // AdSense site verification, in the raw HTML of every page.
  other: { 'google-adsense-account': ADSENSE_PUBLISHER_ID },
  openGraph: {
    title: 'Instrument Tuner',
    description: 'Real-time chromatic instrument tuner',
    url: '/',
    siteName: 'Instrument Tuner',
    type: 'website',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          {children}
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  )
}
