import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { ADSENSE_PUBLISHER_ID, adsenseLoaderSrc } from '@/lib/adsense'

const SRC = join(process.cwd(), 'src')
// Everything TypeScript (allowJs) and next.config (mdx pages) can load.
const SOURCE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|mdx)$/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return SOURCE_FILE.test(name) ? [path] : []
  })
}

// Any way a module can be pulled in: `from '...name'`, a side-effect `import '...name'`,
// import(...) or require(...), with any quote style, a template literal, leading
// /* block */ or // line comments before the paren or specifier, and an optional file extension.
// A block comment ends at its first `*/`: a lazy match could run past it and backtracks exponentially.
const COMMENTS = '(?:\\s|/\\*(?:[^*]|\\*(?!/))*\\*/|//[^\\n]*\\n)*'
function importOf(name: string): RegExp {
  const specifier = `['"\`][^'"\`]*${name}(?:/index)?(?:\\.[cm]?[jt]sx?)?['"\`]`
  return new RegExp(
    `\\bfrom${COMMENTS}${specifier}|\\bimport${COMMENTS}${specifier}|\\b(?:import|require)${COMMENTS}\\(${COMMENTS}${specifier}`,
  )
}

// Paths, relative to src/, of source files outside __tests__ directories whose
// text matches `pattern`.
function filesMatching(pattern: RegExp): string[] {
  return sourceFiles(SRC)
    .filter((file) => pattern.test(readFileSync(file, 'utf8')))
    .map((file) => file.slice(SRC.length + 1))
}

describe('importOf', () => {
  const FORMS: Record<string, string> = {
    'static from': `import { AdBanner } from '@/components/AdBanner'`,
    'dynamic import': `const A = dynamic(() => import('@/components/AdBanner'))`,
    'template literal': 'import(`@/components/AdBanner`)',
    'magic comment': `import(/* webpackChunkName: "ad" */ '@/components/AdBanner')`,
    'line comment before specifier': `import(// why\n '@/components/AdBanner')`,
    'require()': `const { AdBanner } = require('@/components/AdBanner')`,
    'require() with comment': `require(/* x */ "./AdBanner")`,
    'side-effect import': `import '@/components/AdBanner'`,
    'line comment before specifier in from': `import { AdBanner } from // why\n '@/components/AdBanner'`,
    'line comment before specifier in require': `require(// why\n '@/components/AdBanner')`,
    'whitespace before require paren': `require ('@/components/AdBanner')`,
    'whitespace before import paren': `import ('@/components/AdBanner')`,
    'comment before import paren': `import /* c */ ('@/components/AdBanner')`,
    'comment before require paren': `require // c\n ('@/components/AdBanner')`,
    'directory index': `import { AdBanner } from './AdBanner/index'`,
    'directory index with extension': `require('./AdBanner/index.tsx')`,
    '.tsx suffix': `import { AdBanner } from '@/components/AdBanner.tsx'`,
    '.js suffix in dynamic import': `import('./AdBanner.js')`,
    '.mjs suffix in require': `require('./AdBanner.mjs')`,
  }
  for (const [label, source] of Object.entries(FORMS)) {
    it(`matches ${label}`, () => {
      expect(source).toMatch(importOf('AdBanner'))
    })
  }

  it('matches require of next/script with and without .js', () => {
    expect(`require('next/script')`).toMatch(importOf('next/script'))
    expect(`require('next/script.js')`).toMatch(importOf('next/script'))
  })

  it('ignores other modules and bare mentions', () => {
    expect(`import x from '@/components/AdBannerFoo'`).not.toMatch(importOf('AdBanner'))
    expect(`// AdBanner is documented here`).not.toMatch(importOf('AdBanner'))
    expect(`from /* a */ thing /* b */ './AdBanner'`).not.toMatch(importOf('AdBanner'))
  })
})

describe('AdSense placement', () => {
  // The 2026-07-28 rejection: the loader was live on a 28-word homepage. With
  // Auto ads on, the loader alone places ads, so it must never sit in a layout.
  it('only GuideAdSlot mounts the loader, and no app file references the ad script', () => {
    // Any import spelling, static or dynamic: '@/components/AdSenseLoader',
    // './AdSenseLoader', import('...AdSenseLoader') (next/dynamic) ...
    expect(filesMatching(importOf('AdSenseLoader'))).toEqual([
      join('components', 'GuideAdSlot.tsx'),
    ])
    // A second next/script wrapper could smuggle the loader into a layout.
    expect(filesMatching(importOf('next/script'))).toEqual([
      join('components', 'AdSenseLoader.tsx'),
    ])
    for (const file of sourceFiles(join(SRC, 'app'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/adsbygoogle|next\/script/)
    }
  })

  // GuideAdSlot enforces the word floor, but only on the wordCount it is given:
  // mounted on the /guides hub with a literal count it would put ads on a link list.
  it('mounts GuideAdSlot only on the guide article route', () => {
    expect(filesMatching(importOf('GuideAdSlot'))).toEqual([
      join('app', 'guides', '[slug]', 'page.tsx'),
    ])
  })

  // AdBanner renders a unit whenever the env is set; only GuideAdSlot applies the
  // word floor. After a soft navigation from a guide the loader is already in the
  // document, so a stray AdBanner elsewhere could serve.
  it('mounts AdBanner only through GuideAdSlot', () => {
    expect(filesMatching(importOf('AdBanner'))).toEqual([join('components', 'GuideAdSlot.tsx')])
  })

  // A hand-rolled <script src={adsenseLoaderSrc(...)}> or a literal loader URL
  // elsewhere would bypass AdSenseLoader (and so the floor) without next/script.
  it('builds the loader URL only inside AdSenseLoader', () => {
    expect(filesMatching(/adsenseLoaderSrc/)).toEqual([
      join('components', 'AdSenseLoader.tsx'),
      join('lib', 'adsense.ts'),
    ])
    expect(filesMatching(/adsbygoogle\.js/)).toEqual([join('lib', 'adsense.ts')])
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
