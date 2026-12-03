import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { ADSENSE_PUBLISHER_ID, adsenseLoaderSrc } from '@/lib/adsense'

const SRC = join(process.cwd(), 'src')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('AdSense placement', () => {
  // The 2026-07-28 rejection: the loader was live on a 28-word homepage. With
  // Auto ads on, the loader alone places ads, so it must never sit in a layout.
  it('only GuideAdSlot mounts the loader, and no app file references the ad script', () => {
    // Any import path spelling: '@/components/AdSenseLoader', './AdSenseLoader', ...
    const importers = sourceFiles(SRC).filter((file) =>
      /from '[^']*AdSenseLoader'/.test(readFileSync(file, 'utf8')),
    )
    expect(importers.map((file) => file.slice(SRC.length + 1))).toEqual([
      join('components', 'GuideAdSlot.tsx'),
    ])
    // A second next/script wrapper could smuggle the loader into a layout.
    const scriptImporters = sourceFiles(SRC).filter((file) =>
      readFileSync(file, 'utf8').includes("from 'next/script'"),
    )
    expect(scriptImporters.map((file) => file.slice(SRC.length + 1))).toEqual([
      join('components', 'AdSenseLoader.tsx'),
    ])
    for (const file of sourceFiles(join(SRC, 'app'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/adsbygoogle|next\/script/)
    }
  })

  it('points the loader at the AdSense script for the given client', () => {
    expect(adsenseLoaderSrc('ca-pub-1')).toBe(
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1',
    )
  })

  it('verifies the same publisher that ads.txt authorises', () => {
    const adsTxt = readFileSync(join(process.cwd(), 'public', 'ads.txt'), 'utf8')
    expect(ADSENSE_PUBLISHER_ID).toBe('ca-pub-4628379278051632')
    expect(adsTxt).toContain(`google.com, ${ADSENSE_PUBLISHER_ID.replace('ca-', '')}, DIRECT`)
  })
})
