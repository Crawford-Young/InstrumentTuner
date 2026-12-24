import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

import { OfflineSupport } from '@/components/OfflineSupport'

const register = vi.fn<(url: string, options: RegistrationOptions) => Promise<unknown>>()

function pageIs(readyState: DocumentReadyState): void {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue(readyState)
}

describe('OfflineSupport', () => {
  beforeEach(() => {
    register.mockReset().mockResolvedValue({})
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubGlobal('navigator', { serviceWorker: { register } })
    pageIs('complete')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('registers the worker past the HTTP cache and shows nothing', () => {
    const { container } = render(<OfflineSupport />)
    expect(register).toHaveBeenCalledExactlyOnceWith('/sw.js', { updateViaCache: 'none' })
    expect(container).toBeEmptyDOMElement()
  })

  it('waits until the page has loaded', () => {
    pageIs('interactive')
    render(<OfflineSupport />)
    expect(register).not.toHaveBeenCalled()

    window.dispatchEvent(new Event('load'))
    expect(register).toHaveBeenCalledOnce()
  })

  it('forgets about it when the page is left before it has loaded', () => {
    pageIs('interactive')
    render(<OfflineSupport />).unmount()
    window.dispatchEvent(new Event('load'))
    expect(register).not.toHaveBeenCalled()
  })

  it('stays out of development builds, whose files have no hashes', () => {
    vi.stubEnv('NODE_ENV', 'development')
    render(<OfflineSupport />)
    expect(register).not.toHaveBeenCalled()
  })

  describe('when the browser refuses', () => {
    const unhandled = vi.fn()

    beforeEach(() => {
      unhandled.mockReset()
      process.on('unhandledRejection', unhandled)
    })

    afterEach(() => {
      process.off('unhandledRejection', unhandled)
    })

    // Node reports an unhandled rejection once the microtasks are done.
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

    it('ignores a registration that fails', async () => {
      const logged = vi.spyOn(console, 'error')
      register.mockRejectedValue(new DOMException('storage is blocked', 'SecurityError'))
      render(<OfflineSupport />)
      await settle()
      expect(register).toHaveBeenCalledOnce()
      expect(unhandled).not.toHaveBeenCalled()
      expect(logged).not.toHaveBeenCalled()
    })

    it('ignores a browser without service workers', async () => {
      vi.stubGlobal('navigator', {})
      expect(() => render(<OfflineSupport />)).not.toThrow()
      await settle()
      expect(unhandled).not.toHaveBeenCalled()
    })
  })
})
