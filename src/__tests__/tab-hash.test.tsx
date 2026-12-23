import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'

import { TunerApp } from '@/app/_components/TunerApp'

// The tabs are addressable by URL hash, so a link can open a particular tool.

const tab = (name: RegExp): HTMLElement => screen.getByRole('tab', { name })

const expectSelected = async (name: RegExp): Promise<void> => {
  await waitFor(() => expect(tab(name)).toHaveAttribute('aria-selected', 'true'))
}

const goTo = (url: string): void => window.history.replaceState(null, '', url)

afterEach(() => {
  vi.restoreAllMocks()
  goTo('/')
})

describe('opening a tab by URL', () => {
  it.each([
    ['/', /^tuner$/i],
    ['/#note-detector', /note/i],
    ['/#metronome', /metronome/i],
    ['/#duel', /duel/i],
    ['/#nonsense', /^tuner$/i],
    ['/#tuner-and-more', /^tuner$/i],
  ])('%s', async (url, name) => {
    goTo(url)
    render(<TunerApp />)
    await expectSelected(name)
  })

  it('does not start the microphone or move focus', async () => {
    goTo('/#note-detector')
    render(<TunerApp />)
    await expectSelected(/note/i)
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
    expect(document.body).toHaveFocus()
  })
})

describe('a hash change while the page is open', () => {
  it('switches the tab, and an unknown hash means the Tuner', async () => {
    render(<TunerApp />)
    act(() => {
      window.location.hash = '#metronome'
    })
    await expectSelected(/metronome/i)
    act(() => {
      window.location.hash = '#nonsense'
    })
    await expectSelected(/^tuner$/i)
  })

  it('follows a history traversal', async () => {
    render(<TunerApp />)
    act(() => {
      goTo('/#duel')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await expectSelected(/duel/i)
  })

  it('stops listening once the page is gone', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const urlCalls = (spy: typeof add | typeof remove): unknown[][] =>
      spy.mock.calls.filter(([type]) => type === 'hashchange' || type === 'popstate')
    render(<TunerApp />).unmount()
    expect(urlCalls(add)).toHaveLength(2)
    expect(urlCalls(remove)).toEqual(urlCalls(add))
  })

  // A hash typed into the address bar makes an entry with no state, which Next's router can't
  // come Back to until it has been written once.
  it('hands an entry the browser made to the router, and leaves the others alone', () => {
    render(<TunerApp />)
    const replaceState = vi.spyOn(window.history, 'replaceState')

    window.history.pushState(null, '', '/#metronome')
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')))
    expect(replaceState.mock.calls).toEqual([[null, '', window.location.href]])

    window.history.pushState({ routed: true }, '', '/#duel')
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')))
    expect(replaceState).toHaveBeenCalledTimes(1)
  })
})

describe('choosing a tab', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const choose = (name: RegExp): void => {
    fireEvent.mouseDown(tab(name), { button: 0 })
  }

  it('records it in the hash without adding history entries', () => {
    goTo('/?from=test')
    const entries = window.history.length
    render(<TunerApp />)

    choose(/metronome/i)
    expect(window.location.hash).toBe('#metronome')
    expect(tab(/metronome/i)).toHaveAttribute('aria-selected', 'true')

    act(() => void vi.advanceTimersByTime(1000))
    choose(/^tuner$/i)
    expect(window.location.href).toBe(`${window.location.origin}/?from=test`)
    expect(tab(/^tuner$/i)).toHaveAttribute('aria-selected', 'true')
    expect(window.history.length).toBe(entries)
  })

  it("keeps the entry's state, so the router can come back to it", () => {
    window.history.replaceState({ routed: true }, '', '/')
    render(<TunerApp />)
    choose(/metronome/i)
    expect(window.location.hash).toBe('#metronome')
    expect(window.history.state).toEqual({ routed: true })
  })

  // Browsers drop or refuse history writes that come too fast.
  it('follows a held arrow key at once, and lets the URL catch up', () => {
    render(<TunerApp />)
    const replaceState = vi.spyOn(window.history, 'replaceState')
    for (let press = 0; press < 50; press++) {
      choose(/duel/i)
      expect(tab(/duel/i)).toHaveAttribute('aria-selected', 'true')
      choose(/metronome/i)
      expect(tab(/metronome/i)).toHaveAttribute('aria-selected', 'true')
    }
    expect(replaceState).toHaveBeenCalledTimes(1)

    act(() => void vi.advanceTimersByTime(1000))
    expect(replaceState).toHaveBeenCalledTimes(2)
    expect(window.location.hash).toBe('#metronome')
    expect(tab(/metronome/i)).toHaveAttribute('aria-selected', 'true')

    act(() => void vi.advanceTimersByTime(5000))
    expect(replaceState).toHaveBeenCalledTimes(2)
  })

  it('gives way to a hash change that comes before the URL has caught up', () => {
    render(<TunerApp />)
    choose(/metronome/i)
    choose(/note/i)
    act(() => {
      window.history.pushState({}, '', '/#duel')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      vi.advanceTimersByTime(1000)
    })
    expect(tab(/duel/i)).toHaveAttribute('aria-selected', 'true')
    expect(window.location.hash).toBe('#duel')
  })

  it('writes nothing once the page is gone', () => {
    const { unmount } = render(<TunerApp />)
    choose(/metronome/i)
    choose(/duel/i)
    unmount()
    goTo('/guides')
    vi.advanceTimersByTime(1000)
    expect(window.location.href).toBe(`${window.location.origin}/guides`)
  })
})

describe('server rendering', () => {
  let root: Root | undefined
  let container: HTMLElement

  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'))
  })

  afterEach(() => {
    act(() => root?.unmount())
    container.remove()
  })

  it('renders the Tuner, and hydrates into the hashed tab without a mismatch', async () => {
    goTo('/#metronome')
    container.innerHTML = renderToString(<TunerApp />)
    expect(container.querySelector('[role="tab"][aria-selected="true"]')).toHaveTextContent('Tuner')

    const onRecoverableError = vi.fn()
    const consoleError = vi.spyOn(console, 'error')
    await act(async () => {
      root = hydrateRoot(container, <TunerApp />, { onRecoverableError })
    })

    await expectSelected(/metronome/i)
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
  })
})
