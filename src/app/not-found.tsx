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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Page not found</h1>
      <p className="text-muted-foreground">There is nothing at this address.</p>
      <div className="flex gap-4">
        <Link href="/" className="underline underline-offset-4">
          Open the tuner
        </Link>
        <Link href="/guides" className="underline underline-offset-4">
          Browse the guides
        </Link>
      </div>
    </main>
  )
}
