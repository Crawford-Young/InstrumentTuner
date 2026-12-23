'use client'

import { geistMono, geistSans } from '@/app/fonts'
import '@/app/globals.css'
import { RouteErrorFallback } from '@/lib/ui'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <RouteErrorFallback error={error} reset={reset} homeHref="/" />
      </body>
    </html>
  )
}
