export interface Voice {
  /** Amplitude of each partial, fundamental first. */
  readonly partials: readonly number[]
  /** Seconds for a partial to fall by 1/e; omitted = sustained. */
  readonly decaySeconds?: number
  /** String stiffness: stretches the upper partials sharp. */
  readonly inharmonicity?: number
}

export const PLUCK: Voice = {
  partials: [0.51, 0.44, 0.33, 0.21, 0.09, 0.01, 0.08, 0.11, 0.11, 0.08],
  decaySeconds: 0.8,
  inharmonicity: 6e-5,
}
const RMS_LEVEL = 0.2

export function makeTone(
  freq: number,
  samples: number,
  sampleRate: number,
  voice: Voice,
): Float32Array {
  const { partials, decaySeconds = Infinity, inharmonicity = 0 } = voice
  const out = new Float32Array(samples)
  const rms = Math.sqrt(partials.reduce((sum, a) => sum + (a * a) / 2, 0))
  partials.forEach((amplitude, index) => {
    const k = index + 1
    const stretch = Math.sqrt((1 + inharmonicity * k * k) / (1 + inharmonicity))
    const partialFreq = freq * k * stretch
    if (partialFreq >= sampleRate / 2) return
    const omega = (2 * Math.PI * partialFreq) / sampleRate
    for (let i = 0; i < samples; i++) {
      const envelope = Math.exp(-i / sampleRate / decaySeconds)
      out[i] += (amplitude / rms) * RMS_LEVEL * envelope * Math.sin(omega * i + k * 2.4)
    }
  })
  return out
}
