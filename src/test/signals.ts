export interface Voice {
  /** Amplitude of each partial, fundamental first. */
  readonly partials: readonly number[]
  /** Seconds for a partial to fall by 1/e; omitted = sustained. */
  readonly decaySeconds?: number
  /** How much faster each partial fades than the one below it, as a share; omitted = 0. */
  readonly damping?: number
  /** String stiffness: stretches the upper partials sharp. */
  readonly inharmonicity?: number
}

export interface Segment {
  /** null = silence */
  readonly freq: number | null
  readonly seconds: number
  /** Against RMS_LEVEL; omitted = 1. */
  readonly level?: number
}

export const SINE: Voice = { partials: [1] }
export const PLUCK: Voice = {
  partials: [0.51, 0.44, 0.33, 0.21, 0.09, 0.01, 0.08, 0.11, 0.11, 0.08],
  decaySeconds: 0.8,
  inharmonicity: 6e-5,
}
/** Trumpet-like: the 2nd and 3rd partials are ~3x stronger than the fundamental. */
export const BRASS: Voice = { partials: [0.35, 1, 0.9, 0.6, 0.45, 0.3, 0.2, 0.12] }

export const RMS_LEVEL = 0.2

export function semitonesFrom(freq: number, semitones: number): number {
  return freq * 2 ** (semitones / 12)
}

export function makeTone(
  freq: number,
  samples: number,
  sampleRate: number,
  voice: Voice = SINE,
): Float32Array {
  const { partials, decaySeconds = Infinity, damping = 0, inharmonicity = 0 } = voice
  const out = new Float32Array(samples)
  const rms = Math.sqrt(partials.reduce((sum, a) => sum + (a * a) / 2, 0))
  partials.forEach((amplitude, index) => {
    const k = index + 1
    const stretch = Math.sqrt((1 + inharmonicity * k * k) / (1 + inharmonicity))
    const partialFreq = freq * k * stretch
    if (partialFreq >= sampleRate / 2) return
    const omega = (2 * Math.PI * partialFreq) / sampleRate
    const partialDecay = decaySeconds / (1 + damping * index)
    for (let i = 0; i < samples; i++) {
      const envelope = Math.exp(-i / sampleRate / partialDecay)
      out[i] += (amplitude / rms) * RMS_LEVEL * envelope * Math.sin(omega * i + k * 2.4)
    }
  })
  return out
}

/** Joins the segments into one recording, preceded by `leadIn` samples of silence. */
export function makeStream(
  segments: readonly Segment[],
  sampleRate: number,
  voice: Voice,
  leadIn: number,
): Float32Array {
  const parts = segments.map(({ freq, seconds, level = 1 }) => {
    const samples = Math.round(seconds * sampleRate)
    if (freq === null) return new Float32Array(samples)
    return makeTone(freq, samples, sampleRate, voice).map((sample) => level * sample)
  })
  const out = new Float32Array(leadIn + parts.reduce((sum, p) => sum + p.length, 0))
  let position = leadIn
  for (const part of parts) {
    out.set(part, position)
    position += part.length
  }
  return out
}

/** Mains hum as a cable or amplifier picks it up: the fundamental and two weaker harmonics. */
export const HUM: Voice = { partials: [1, 0.3, 0.3] }

/** What a Web Audio high-pass BiquadFilterNode does to the samples (Q is in dB there). */
export function highPass(
  samples: Float32Array,
  sampleRate: number,
  cutoff: number,
  qDecibels: number,
): Float32Array {
  const omega = (2 * Math.PI * cutoff) / sampleRate
  const cos = Math.cos(omega)
  const alpha = Math.sin(omega) / (2 * 10 ** (qDecibels / 20))
  const out = new Float32Array(samples.length)
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  samples.forEach((x, i) => {
    const feedForward = ((1 + cos) / 2) * (x - 2 * x1 + x2)
    const y = (feedForward + 2 * cos * y1 - (1 - alpha) * y2) / (1 + alpha)
    ;[x1, x2, y1, y2] = [x, x1, y, y1]
    out[i] = y
  })
  return out
}

const LCG_MULTIPLIER = 16807
const LCG_MODULUS = 2147483647

/** White Gaussian noise of the given RMS level; the same seed always gives the same noise. */
export function makeNoise(samples: number, level: number, seed: number): Float32Array {
  let state = seed
  const random = (): number => {
    state = (state * LCG_MULTIPLIER) % LCG_MODULUS
    return state / LCG_MODULUS
  }
  return new Float32Array(samples).map(
    () => level * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()),
  )
}
