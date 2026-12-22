import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import { GuideAdSlot } from '@/components/GuideAdSlot'
import { MIN_GUIDE_WORDS } from '@/lib/guide-content'

// next/script injects after hydration; render its props so the test sees the src.
vi.mock('next/script', () => ({
  default: ({ src }: { readonly src: string }) => <span data-testid="next-script" data-src={src} />,
}))

const LOADER = '[data-src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'

function stubAdsEnv(): void {
  vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-test123')
  vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT', '9999999999')
}

afterEach(() => {
  vi.unstubAllEnvs()
  delete (window as { adsbygoogle?: unknown }).adsbygoogle
})

describe('GuideAdSlot', () => {
  it('renders no ad below the content floor even with ads configured', () => {
    stubAdsEnv()
    const { container } = render(<GuideAdSlot wordCount={MIN_GUIDE_WORDS - 1} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders the ad unit at the floor when ads are configured', () => {
    stubAdsEnv()
    const { container } = render(<GuideAdSlot wordCount={MIN_GUIDE_WORDS} />)
    expect(container.querySelector('ins.adsbygoogle')).not.toBeNull()
  })

  it('mounts the AdSense loader with the configured client at the floor', () => {
    stubAdsEnv()
    const { container } = render(<GuideAdSlot wordCount={MIN_GUIDE_WORDS} />)
    expect(container.querySelector(LOADER)?.getAttribute('data-src')).toBe(
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-test123',
    )
  })

  it('mounts the loader without a slot, so a client-only config still verifies', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-test123')
    const { container } = render(<GuideAdSlot wordCount={MIN_GUIDE_WORDS} />)
    expect(container.querySelector(LOADER)).not.toBeNull()
    expect(container.querySelector('ins.adsbygoogle')).toBeNull()
  })

  it('renders nothing when ads are not configured', () => {
    const { container } = render(<GuideAdSlot wordCount={MIN_GUIDE_WORDS} />)
    expect(container).toBeEmptyDOMElement()
  })
})
