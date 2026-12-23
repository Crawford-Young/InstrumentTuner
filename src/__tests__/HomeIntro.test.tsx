import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { HomeIntro, INTRO_GUIDE_SLUGS } from '@/components/HomeIntro'
import { GUIDES } from '@/lib/guides'
import { INSTRUMENTS } from '@/lib/instruments'

describe('HomeIntro', () => {
  it('introduces the site under its own heading', () => {
    render(<HomeIntro />)
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'A free tuner, metronome and tempo game in your browser',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/never recorded or sent to a server/)).toBeInTheDocument()
  })

  it('names the alternate tunings the picker offers', () => {
    render(<HomeIntro />)
    const intro = screen.getByRole('region').textContent!.toLowerCase()
    for (const { name } of INSTRUMENTS) {
      expect(intro).toContain(name.toLowerCase().replace('ukulele low g', 'ukulele in low g'))
    }
  })

  it('says that the tools work offline, in one line', () => {
    render(<HomeIntro />)
    expect(
      screen.getAllByText(
        /After your first visit, all four tools also open without a connection\./,
      ),
    ).toHaveLength(1)
  })

  it('links the three starter guides by title to their pages', () => {
    render(<HomeIntro />)
    expect(screen.getByRole('link', { name: 'How to Tune a Guitar by Ear' })).toHaveAttribute(
      'href',
      '/guides/how-to-tune-a-guitar-by-ear',
    )
    expect(
      screen.getByRole('link', { name: 'Reading a Chromatic Tuner: What Cents Mean' }),
    ).toHaveAttribute('href', '/guides/reading-a-chromatic-tuner')
    expect(screen.getByRole('link', { name: 'Standard Tuning Reference' })).toHaveAttribute(
      'href',
      '/guides/standard-tuning-reference',
    )
  })

  it('only names guides that exist in the registry', () => {
    const slugs = GUIDES.map((guide) => guide.slug)
    for (const slug of INTRO_GUIDE_SLUGS) expect(slugs).toContain(slug)
  })
})
