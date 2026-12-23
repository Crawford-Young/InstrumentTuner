import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const GUIDES_DIR = join(process.cwd(), 'src', 'content', 'guides')
// Links to the homepage, with or without a tab hash.
const TOOL_LINK = /\[([^\]]+)\]\((\/(?:#[^)]*)?)\)/g

// Every link from a guide to the app, as "words -> href".
function toolLinks(file: string): string[] {
  const source = readFileSync(join(GUIDES_DIR, file), 'utf8')
  return [...source.matchAll(TOOL_LINK)].map(
    ([, words, href]) => `${words.replace(/\s+/g, ' ')} -> ${href}`,
  )
}

describe('guide links to the app', () => {
  it('open the tool their words name', () => {
    const links = Object.fromEntries(
      readdirSync(GUIDES_DIR)
        .map((file) => [file.replace('.mdx', ''), toolLinks(file)] as const)
        .filter(([, found]) => found.length > 0),
    )
    expect(links).toEqual({
      'dadgad-tuning': ['the chromatic tuner -> /'],
      'drop-d-tuning': ['the chromatic tuner -> /'],
      'how-to-tune-a-guitar-by-ear': ['the one on this site -> /', 'the chromatic tuner -> /'],
      'metronome-basics': ['the metronome on this site -> /#metronome'],
      // The last one is followed by "Open the Duel tab on", so it lands there.
      'metronome-duel-guide': [
        "this site's metronome -> /#metronome",
        'the metronome -> /#metronome',
        'the tuner -> /#duel',
      ],
      'open-g-and-open-d-tuning': ['the tuner -> /'],
      'reading-a-chromatic-tuner': ["this site's tuner -> /", 'the tuner -> /'],
      'standard-tuning-reference': ['tuner -> /', 'tuner -> /'],
    })
  })
})
