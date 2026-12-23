import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    const remove = vi.spyOn(window, 'removeEventListener')
    render(<TunerApp />).unmount()
    const removed = remove.mock.calls.map(([type]) => type)
    expect(removed).toEqual(expect.arrayContaining(['hashchange', 'popstate']))
  })
})

describe('choosing a tab', () => {
  it('records it in the hash without adding history entries', async () => {
    const user = userEvent.setup()
    goTo('/?from=test')
    const entries = window.history.length
    render(<TunerApp />)

    await user.click(tab(/metronome/i))
    expect(window.location.hash).toBe('#metronome')
    await expectSelected(/metronome/i)

    await user.click(tab(/duel/i))
    expect(window.location.hash).toBe('#duel')

    await user.click(tab(/^tuner$/i))
    expect(window.location.href).toBe(`${window.location.origin}/?from=test`)
    await expectSelected(/^tuner$/i)
    expect(window.history.length).toBe(entries)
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
