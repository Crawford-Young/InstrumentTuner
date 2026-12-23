import { describe, it, expect } from 'vitest'
import { INSTRUMENTS, INSTRUMENT_GROUPS, detectClosestString } from '@/lib/instruments'
import { ALL_NOTES, CONCERT_PITCH } from '@/lib/pitch'

const SEMITONES = 12
const CONCERT_A_OCTAVE = 4
// Octave numbers change at C, three semitones above A.
const SEMITONES_FROM_A_TO_C = 3
const TRUMPET_TRANSPOSITION = -2

// The equal-tempered pitch of a note name such as "F#3".
function pitchOf(name: string): number {
  const [, letter, octave] = name.match(/^([A-G]#?)(\d)$/)!
  const aboveA = ALL_NOTES.findIndex((note) => note === letter)
  const octavesFromConcertA =
    Number(octave) - CONCERT_A_OCTAVE - (aboveA >= SEMITONES_FROM_A_TO_C ? 1 : 0)
  return CONCERT_PITCH * 2 ** (octavesFromConcertA + aboveA / SEMITONES)
}

describe('INSTRUMENTS config', () => {
  it('includes Guitar, Ukulele, and Bb Trumpet', () => {
    const ids = INSTRUMENTS.map((i) => i.id)
    expect(ids).toContain('guitar')
    expect(ids).toContain('ukulele')
    expect(ids).toContain('bb-trumpet')
  })

  it('Guitar has 6 strings', () => {
    const guitar = INSTRUMENTS.find((i) => i.id === 'guitar')!
    expect(guitar.strings).toHaveLength(6)
  })

  it('Ukulele has 4 strings', () => {
    const uke = INSTRUMENTS.find((i) => i.id === 'ukulele')!
    expect(uke.strings).toHaveLength(4)
  })

  it('Bb Trumpet has 8 notes', () => {
    const trumpet = INSTRUMENTS.find((i) => i.id === 'bb-trumpet')!
    expect(trumpet.strings).toHaveLength(8)
  })

  it('Bb Trumpet written C4 maps to concert Bb3 (233.08 Hz)', () => {
    const trumpet = INSTRUMENTS.find((i) => i.id === 'bb-trumpet')!
    const c4 = trumpet.strings.find((s) => s.name === 'C4')
    expect(c4?.frequency).toBe(233.08)
  })

  it('all strings have positive frequency', () => {
    for (const instrument of INSTRUMENTS) {
      for (const string of instrument.strings) {
        expect(string.frequency).toBeGreaterThan(0)
      }
    }
  })

  it('all strings have non-empty names', () => {
    for (const instrument of INSTRUMENTS) {
      for (const string of instrument.strings) {
        expect(string.name.length).toBeGreaterThan(0)
      }
    }
  })

  it('Guitar E2 string is 82.41 Hz', () => {
    const guitar = INSTRUMENTS.find((i) => i.id === 'guitar')!
    expect(guitar.strings[0]).toEqual({ name: 'E2', frequency: 82.41 })
  })

  it('Ukulele A4 string is 440.0 Hz', () => {
    const uke = INSTRUMENTS.find((i) => i.id === 'ukulele')!
    const a4 = uke.strings.find((s) => s.name === 'A4')
    expect(a4?.frequency).toBe(440.0)
  })
})

describe('tunings', () => {
  it.each([
    ['guitar', 'Guitar', 'E2 A2 D3 G3 B3 E4'],
    ['guitar-half-step-down', 'Half step down', 'D#2 G#2 C#3 F#3 A#3 D#4'],
    ['guitar-drop-d', 'Drop D', 'D2 A2 D3 G3 B3 E4'],
    ['guitar-dadgad', 'DADGAD', 'D2 A2 D3 G3 A3 D4'],
    ['guitar-open-g', 'Open G', 'D2 G2 D3 G3 B3 D4'],
    ['guitar-open-d', 'Open D', 'D2 A2 D3 F#3 A3 D4'],
    ['ukulele', 'Ukulele', 'G4 C4 E4 A4'],
    ['ukulele-low-g', 'Ukulele low G', 'G3 C4 E4 A4'],
    ['bb-trumpet', 'Bb Trumpet', 'C4 D4 E4 F4 G4 A4 B4 C5'],
    ['chromatic', 'Chromatic', ''],
  ])('%s is named "%s" and tunes to %s', (id, name, notes) => {
    const instrument = INSTRUMENTS.find((i) => i.id === id)
    expect(instrument?.name).toBe(name)
    expect(instrument?.strings.map((string) => string.name).join(' ')).toBe(notes)
  })

  it('lists them by instrument, in picker order', () => {
    expect(INSTRUMENT_GROUPS.map((g) => [g.name, g.instruments.map((i) => i.name)])).toEqual([
      ['Guitar', ['Guitar', 'Half step down', 'Drop D', 'DADGAD', 'Open G', 'Open D']],
      ['Ukulele', ['Ukulele', 'Ukulele low G']],
      ['Trumpet', ['Bb Trumpet']],
      ['Any instrument', ['Chromatic']],
    ])
    expect(INSTRUMENTS).toEqual(INSTRUMENT_GROUPS.flatMap((g) => g.instruments))
  })

  it.each(INSTRUMENTS)('$name frequencies are equal temperament, to 2 decimals', (instrument) => {
    const shift = instrument.id === 'bb-trumpet' ? 2 ** (TRUMPET_TRANSPOSITION / SEMITONES) : 1
    for (const { name, frequency } of instrument.strings) {
      expect(frequency, name).toBe(Number((pitchOf(name) * shift).toFixed(2)))
    }
  })

  it.each(INSTRUMENTS)('$name never repeats a string name', ({ strings }) => {
    expect(new Set(strings.map((string) => string.name)).size).toBe(strings.length)
  })
})

describe('detectClosestString', () => {
  const guitar = INSTRUMENTS.find((i) => i.id === 'guitar')!
  const uke = INSTRUMENTS.find((i) => i.id === 'ukulele')!

  it('detects Guitar E2 at 82.41 Hz', () => {
    expect(detectClosestString(82.41, guitar).name).toBe('E2')
  })

  it('detects Guitar A2 at 110 Hz', () => {
    expect(detectClosestString(110.0, guitar).name).toBe('A2')
  })

  it('detects Guitar E4 (high E) at 329.63 Hz', () => {
    expect(detectClosestString(329.63, guitar).name).toBe('E4')
  })

  it('detects Ukulele G4 at 392 Hz', () => {
    expect(detectClosestString(392.0, uke).name).toBe('G4')
  })

  it('detects closest when slightly off frequency', () => {
    expect(detectClosestString(85, guitar).name).toBe('E2')
  })

  it('picks lower string when equidistant', () => {
    // Midpoint between E2 (82.41) and A2 (110): ~96.2 Hz — closer to E2
    expect(detectClosestString(90, guitar).name).toBe('E2')
  })
  // 95.7 Hz is 13.3 Hz above E2 and 14.3 Hz below A2, but 259 cents above and 241 below.
  it('measures distance in cents, not hertz', () => {
    expect(detectClosestString(95.7, guitar).name).toBe('A2')
  })
})
