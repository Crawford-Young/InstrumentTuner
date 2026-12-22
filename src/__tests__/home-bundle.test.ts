import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')
const ENTRY = 'app/_components/TunerApp.tsx'
const EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts']
// The guide registry (pulls in zod), the server-rendered intro, and zod itself.
const FORBIDDEN = /(?:^|\/)(?:lib\/guides|HomeIntro)(?:\.\w+|\/index\.\w+)?$|^zod(?:\/|$)/
// Whitespace, /* block */ and // line comments, allowed between any two tokens.
const GAP = '(?:\\s|/\\*(?:[^*]|\\*(?!/))*\\*/|//[^\\n]*\\n)*'
const SPECIFIER = new RegExp(
  `(?:\\bfrom|\\bimport(?:${GAP}\\()?|\\brequire${GAP}\\()${GAP}['"\`]([^'"\`]+)['"\`]`,
  'g',
)
// One whole type-only clause (`X`, `X, {…}`, `{…}`, `* as ns`), so that a type
// declaration can't run on into the next statement's `from`.
const NAMES = `(?:\\{[^}]*\\}|\\*(?:${GAP}as\\s+[\\w$]+)?)`
const TYPE_ONLY_IMPORT = new RegExp(
  `\\b(?:import|export)\\s+type\\b${GAP}(?:(?:[\\w$]+${GAP},${GAP})?${NAMES}|[\\w$]+)${GAP}from${GAP}['"][^'"]*['"]`,
  'g',
)

type Sources = Readonly<Record<string, string>>

// Runtime module specifiers; `import type` / `export type` vanish at build time.
function specifiers(source: string): string[] {
  return [...source.replace(TYPE_ONLY_IMPORT, '').matchAll(SPECIFIER)].map((m) => m[1])
}

// Resolve a local ('@/' or relative) specifier to a key of `sources`: exact,
// with an extension, or a directory index. Packages return undefined.
function resolveLocal(spec: string, from: string, sources: Sources): string | undefined {
  let base: string
  if (spec.startsWith('@/')) base = spec.slice(2)
  else if (spec.startsWith('.')) base = posix.join(posix.dirname(from), spec)
  else return undefined
  const candidates = [
    base,
    ...EXTENSIONS.map((e) => `${base}.${e}`),
    ...EXTENSIONS.map((e) => `${base}/index.${e}`),
  ]
  return candidates.find((c) => c in sources)
}

// Every forbidden module reachable from `entry` through local runtime imports,
// as "importer -> specifier".
function leaks(entry: string, sources: Sources): string[] {
  const found: string[] = []
  const seen = new Set<string>()
  const queue = [entry]
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue
    seen.add(file)
    for (const spec of specifiers(sources[file])) {
      const resolved = resolveLocal(spec, file, sources)
      if (FORBIDDEN.test(resolved ?? spec.replace(/^@\//, ''))) found.push(`${file} -> ${spec}`)
      if (resolved) queue.push(resolved)
    }
  }
  return found
}

function loadSources(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (d: string): void => {
    for (const name of readdirSync(d)) {
      const path = join(d, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/.test(name))
        out[
          path
            .slice(dir.length + 1)
            .split('\\')
            .join('/')
        ] = readFileSync(path, 'utf8')
    }
  }
  walk(dir)
  return out
}

// The homepage tool is a client component; HomeIntro renders on the server and
// reaches it as children. If anything the client module reaches imports the intro
// or the guide registry, zod (used by src/lib/guides.ts) ships to the browser again.
describe('homepage client bundle', () => {
  it('keeps the guide registry and the intro out of the client tool, transitively', () => {
    const sources = loadSources(SRC)
    expect(sources[ENTRY].startsWith("'use client'")).toBe(true)
    expect(leaks(ENTRY, sources)).toEqual([])
  })

  describe('leaks()', () => {
    it('catches a transitive leak through @/ and relative imports and directory indexes', () => {
      const sources = {
        'app/Tuner.tsx': `import { A } from '@/components/a'`,
        'components/a/index.ts': `export { B } from './b'`,
        'components/a/b.ts': `const g = require('../../lib/guides')`,
        'lib/guides.ts': `import { z } from 'zod'`,
      }
      expect(leaks('app/Tuner.tsx', sources)).toEqual([
        'components/a/b.ts -> ../../lib/guides',
        'lib/guides.ts -> zod',
      ])
    })

    it('catches HomeIntro, zod and dynamic imports', () => {
      const sources = {
        'e.tsx': `import('./HomeIntro')\nimport { z } from 'zod'\nimport x from "./e"`,
        'HomeIntro.tsx': '',
      }
      expect(leaks('e.tsx', sources)).toEqual(['e.tsx -> ./HomeIntro', 'e.tsx -> zod'])
    })

    it('does not let a type declaration swallow the next statement', () => {
      const sources = {
        'e.ts': `export type Foo = number\nexport { GUIDES } from '@/lib/guides'`,
      }
      expect(leaks('e.ts', sources)).toEqual(['e.ts -> @/lib/guides'])
    })

    it.each([
      `import type G from '@/lib/guides'`,
      `import type G, { H } from '@/lib/guides'`,
      `import type {\n  G,\n  H,\n} from '@/lib/guides'`,
      `import type * as guides from '@/lib/guides'`,
      `export type { G } from '@/lib/guides'`,
      `export type * from '@/lib/guides'`,
      `import type /* c */ { G } from // c\n '@/lib/guides'`,
    ])('ignores the type-only clause %j', (source) => {
      expect(leaks('e.ts', { 'e.ts': source })).toEqual([])
    })

    it.each([
      `import(/* c */ '@/components/HomeIntro')`,
      `import(// c\n '@/components/HomeIntro')`,
      `import /* c */ ('@/components/HomeIntro')`,
      `import /* c */ '@/components/HomeIntro'`,
      `import { H } from /* c */ '@/components/HomeIntro'`,
      `export * from // c\n '@/components/HomeIntro'`,
      `require(/* c */ '@/components/HomeIntro')`,
      `require // c\n (// c\n '@/components/HomeIntro')`,
    ])('sees through comments in %j', (source) => {
      expect(leaks('e.ts', { 'e.ts': source })).toEqual(['e.ts -> @/components/HomeIntro'])
    })

    it('ignores type-only imports, unrelated packages and unreachable files', () => {
      const sources = {
        'e.tsx': `import type { G } from '@/lib/guides'\nimport { useState } from 'react'\nimport './x'`,
        'x.ts': '',
        'lonely.ts': `import { z } from 'zod'`,
      }
      expect(leaks('e.tsx', sources)).toEqual([])
    })
  })
})
