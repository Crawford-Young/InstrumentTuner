'use client'

import { Geist, Geist_Mono } from 'next/font/google'
import '@/app/globals.css'
import { RouteErrorFallback } from '@/lib/ui'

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
