import { describe, expect, it } from 'vitest'

import { ADSENSE_HOSTS, CSP_HEADER_NAME, buildCsp } from '@/lib/csp'

function directive(csp: string, name: string): string {
  const found = csp.split('; ').find((d) => d.startsWith(`${name} `))
  if (found === undefined) throw new Error(`missing directive ${name}`)
  return found
}

describe('buildCsp', () => {
  const prod = buildCsp({ isDev: false })
  const dev = buildCsp({ isDev: true })

  it('ships report-only until production ads are verified clean', () => {
    expect(CSP_HEADER_NAME).toBe('Content-Security-Policy-Report-Only')
  })

  it('locks the defaults to this origin', () => {
    expect(directive(prod, 'default-src')).toBe("default-src 'self'")
    expect(directive(prod, 'object-src')).toBe("object-src 'none'")
    expect(directive(prod, 'base-uri')).toBe("base-uri 'self'")
    expect(directive(prod, 'frame-ancestors')).toBe("frame-ancestors 'self'")
  })

  it('allows the AdSense loader, its requests and its iframes', () => {
    for (const host of ADSENSE_HOSTS) {
      expect(directive(prod, 'script-src')).toContain(host)
      expect(directive(prod, 'connect-src')).toContain(host)
      expect(directive(prod, 'frame-src')).toContain(host)
    }
    expect(directive(prod, 'script-src')).toContain('https://pagead2.googlesyndication.com')
  })

  it('never allows eval in production', () => {
    expect(prod).not.toContain("'unsafe-eval'")
    expect(prod).not.toContain('va.vercel-scripts.com')
  })

  it('allows eval and the analytics debug script under next dev', () => {
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'")
    expect(directive(dev, 'script-src')).toContain('https://va.vercel-scripts.com')
    expect(directive(dev, 'connect-src')).toContain('https://va.vercel-scripts.com')
  })
})
