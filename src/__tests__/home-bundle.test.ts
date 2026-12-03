import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The homepage tool is a client component; HomeIntro renders on the server and
// reaches it as children. If the client module imports the intro or the guide
// registry directly, zod (used by src/lib/guides.ts) ships to the browser again.
describe('homepage client bundle', () => {
  it('keeps the guide registry and the intro out of the client tool', () => {
    const tunerApp = readFileSync(
      join(process.cwd(), 'src', 'app', '_components', 'TunerApp.tsx'),
      'utf8',
    )
    expect(tunerApp.startsWith("'use client'")).toBe(true)
    expect(tunerApp).not.toMatch(/['"]@\/lib\/guides['"]|HomeIntro|['"]zod['"]/)
  })
})
