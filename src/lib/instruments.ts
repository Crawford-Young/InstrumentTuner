import { centDeviation } from '@/lib/pitch'

export interface StringTuning {
  readonly name: string
  readonly frequency: number
}

export interface Instrument {
  readonly id: string
  readonly name: string
  /** Empty for Chromatic, whose target is whichever note is nearest. */
  readonly strings: readonly StringTuning[]
}

export interface InstrumentGroup {
  readonly name: string
  readonly instruments: readonly Instrument[]
}

export const INSTRUMENT_GROUPS: readonly InstrumentGroup[] = [
  {
    name: 'Guitar',
    instruments: [
      {
        id: 'guitar',
        name: 'Guitar',
        strings: [
          { name: 'E2', frequency: 82.41 },
          { name: 'A2', frequency: 110.0 },
          { name: 'D3', frequency: 146.83 },
          { name: 'G3', frequency: 196.0 },
          { name: 'B3', frequency: 246.94 },
          { name: 'E4', frequency: 329.63 },
        ],
      },
      {
        id: 'guitar-half-step-down',
        name: 'Half step down',
        strings: [
          { name: 'D#2', frequency: 77.78 },
          { name: 'G#2', frequency: 103.83 },
          { name: 'C#3', frequency: 138.59 },
          { name: 'F#3', frequency: 185.0 },
          { name: 'A#3', frequency: 233.08 },
          { name: 'D#4', frequency: 311.13 },
        ],
      },
      {
        id: 'guitar-drop-d',
        name: 'Drop D',
        strings: [
          { name: 'D2', frequency: 73.42 },
          { name: 'A2', frequency: 110.0 },
          { name: 'D3', frequency: 146.83 },
          { name: 'G3', frequency: 196.0 },
          { name: 'B3', frequency: 246.94 },
          { name: 'E4', frequency: 329.63 },
        ],
      },
      {
        id: 'guitar-dadgad',
        name: 'DADGAD',
        strings: [
          { name: 'D2', frequency: 73.42 },
          { name: 'A2', frequency: 110.0 },
          { name: 'D3', frequency: 146.83 },
          { name: 'G3', frequency: 196.0 },
          { name: 'A3', frequency: 220.0 },
          { name: 'D4', frequency: 293.66 },
        ],
      },
      {
        id: 'guitar-open-g',
        name: 'Open G',
        strings: [
          { name: 'D2', frequency: 73.42 },
          { name: 'G2', frequency: 98.0 },
          { name: 'D3', frequency: 146.83 },
          { name: 'G3', frequency: 196.0 },
          { name: 'B3', frequency: 246.94 },
          { name: 'D4', frequency: 293.66 },
        ],
      },
      {
        id: 'guitar-open-d',
        name: 'Open D',
        strings: [
          { name: 'D2', frequency: 73.42 },
          { name: 'A2', frequency: 110.0 },
          { name: 'D3', frequency: 146.83 },
          { name: 'F#3', frequency: 185.0 },
          { name: 'A3', frequency: 220.0 },
          { name: 'D4', frequency: 293.66 },
        ],
      },
    ],
  },
  {
    name: 'Ukulele',
    instruments: [
      {
        id: 'ukulele',
        name: 'Ukulele',
        strings: [
          { name: 'G4', frequency: 392.0 },
          { name: 'C4', frequency: 261.63 },
          { name: 'E4', frequency: 329.63 },
          { name: 'A4', frequency: 440.0 },
        ],
      },
      {
        id: 'ukulele-low-g',
        name: 'Ukulele low G',
        strings: [
          { name: 'G3', frequency: 196.0 },
          { name: 'C4', frequency: 261.63 },
          { name: 'E4', frequency: 329.63 },
          { name: 'A4', frequency: 440.0 },
        ],
      },
    ],
  },
  {
    name: 'Trumpet',
    instruments: [
      {
        id: 'bb-trumpet',
        name: 'Bb Trumpet',
        // Written note names; frequencies are concert pitch (written pitch down a major 2nd)
        strings: [
          { name: 'C4', frequency: 233.08 },
          { name: 'D4', frequency: 261.63 },
          { name: 'E4', frequency: 293.66 },
          { name: 'F4', frequency: 311.13 },
          { name: 'G4', frequency: 349.23 },
          { name: 'A4', frequency: 392.0 },
          { name: 'B4', frequency: 440.0 },
          { name: 'C5', frequency: 466.16 },
        ],
      },
    ],
  },
  {
    name: 'Any instrument',
    instruments: [{ id: 'chromatic', name: 'Chromatic', strings: [] }],
  },
]

export const INSTRUMENTS: readonly Instrument[] = INSTRUMENT_GROUPS.flatMap(
  (group) => group.instruments,
)

/** The string nearest in cents. The instrument must have strings, so not Chromatic. */
export function detectClosestString(frequency: number, instrument: Instrument): StringTuning {
  const distance = (string: StringTuning): number =>
    Math.abs(centDeviation(frequency, string.frequency))
  return instrument.strings.reduce((closest, string) =>
    distance(string) < distance(closest) ? string : closest,
  )
}
