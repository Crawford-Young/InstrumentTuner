import type { Metadata } from 'next'
import Link from 'next/link'

// A 404 must not inherit the root layout's canonical ('/') or og:url: that
// would point a noindex page at the homepage. Null clears both.
export const metadata: Metadata = {
  title: 'Page not found | Instrument Tuner',
  alternates: { canonical: null },
  openGraph: null,
}

export default function NotFound(): React.ReactNode {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 px-page text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Page not found</h1>
      <p className="text-muted-foreground">There is nothing at this address.</p>
      <div className="flex gap-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-md px-2 underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open the tuner
        </Link>
        <Link
          href="/guides"
          className="inline-flex min-h-11 items-center rounded-md px-2 underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Browse the guides
        </Link>
      </div>
    </main>
  )
}
