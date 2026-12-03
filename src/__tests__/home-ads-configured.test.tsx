import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

import Home from '@/app/page'
import { ADSENSE_PUBLISHER_ID } from '@/lib/adsense'

// next/script injects after hydration; render a marker so a mounted loader is visible.
vi.mock('next/script', () => ({
  default: ({ src }: { readonly src: string }) => <span data-testid="next-script" data-src={src} />,
}))

afterEach(() => {
  vi.unstubAllEnvs()
})

// The 2026-07-28 AdSense rejection was ad code on the bare tool page. With ads
// switched on, as in production, the homepage must still serve no ad unit and
// no loader. Real components, real env: this is the guard e2e can't be, since
// e2e runs with the ad env unset.
describe('homepage with ads configured', () => {
  it('serves no ad unit and no AdSense loader', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', ADSENSE_PUBLISHER_ID)
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT', '1234567890')
    const { container } = render(<Home />)
    expect(container.querySelector('ins.adsbygoogle')).toBeNull()
    expect(container.querySelector('[data-testid="next-script"]')).toBeNull()
  })
})
