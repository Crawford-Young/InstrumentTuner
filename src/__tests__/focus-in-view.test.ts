import { describe, it, expect, vi } from 'vitest'

import { focusInView } from '@/lib/focus-in-view'

describe('focusInView', () => {
  it('focuses first, then scrolls itself instead of leaving that to the browser', () => {
    const heading = document.createElement('h1')
    const calls: unknown[] = []
    vi.spyOn(heading, 'focus').mockImplementation((options) => calls.push(['focus', options]))
    vi.spyOn(heading, 'scrollIntoView').mockImplementation((options) =>
      calls.push(['scroll', options]),
    )

    focusInView(heading)

    expect(calls).toEqual([
      ['focus', { preventScroll: true }],
      ['scroll', { block: 'nearest' }],
    ])
  })
})
