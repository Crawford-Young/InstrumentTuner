import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import manifest from '@/app/manifest'

// PNG layout: 8-byte signature, then IHDR with width, height, bit depth and colour type.
const WIDTH_OFFSET = 16
const HEIGHT_OFFSET = 20
const COLOR_TYPE_OFFSET = 25
const PNG_RGB = 2
const DARK_BACKGROUND = '#09090b'

interface PngHeader {
  readonly width: number
  readonly height: number
  readonly colorType: number
}

function pngHeader(relativePath: string): PngHeader {
  const data = readFileSync(path.resolve(__dirname, '../..', relativePath))
  return {
    width: data.readUInt32BE(WIDTH_OFFSET),
    height: data.readUInt32BE(HEIGHT_OFFSET),
    colorType: data.readUInt8(COLOR_TYPE_OFFSET),
  }
}

describe('share image', () => {
  it('is an opaque 1200x630 PNG with alt text naming the site', () => {
    expect(pngHeader('src/app/opengraph-image.png')).toEqual({
      width: 1200,
      height: 630,
      colorType: PNG_RGB,
    })
    const alt = readFileSync(path.resolve(__dirname, '../app/opengraph-image.alt.txt'), 'utf8')
    expect(alt).toContain("Cy's Music")
    // Next copies the file verbatim into the meta tag, newline included.
    expect(alt).toBe(alt.trim())
  })
})

describe('apple touch icon', () => {
  it('is an opaque 180x180 PNG', () => {
    expect(pngHeader('src/app/apple-icon.png')).toEqual({
      width: 180,
      height: 180,
      colorType: PNG_RGB,
    })
  })
})

describe('web manifest', () => {
  it('names the site and opens the tuner standalone in the dark theme', () => {
    expect(manifest()).toMatchObject({
      name: "Cy's Music",
      short_name: "Cy's Music",
      start_url: '/',
      display: 'standalone',
      background_color: DARK_BACKGROUND,
      theme_color: DARK_BACKGROUND,
    })
  })

  it('lists 192 and 512 icons plus a separate maskable one', () => {
    const icons = manifest().icons ?? []
    expect(icons.map((icon) => [icon.sizes, icon.purpose ?? 'any'])).toEqual([
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable'],
    ])
  })

  it('points every icon at an opaque PNG of the declared size', () => {
    for (const icon of manifest().icons ?? []) {
      const { width, height, colorType } = pngHeader(`public${icon.src}`)
      expect([`${width}x${height}`, colorType], icon.src).toEqual([icon.sizes, PNG_RGB])
    }
  })
})
