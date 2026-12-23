import { vi, beforeEach } from 'vitest'

// Import jest-dom matchers
import '@testing-library/jest-dom/vitest'

const mockGetFloatTimeDomainData = vi.fn((array: Float32Array) => array.fill(0))
const mockConnect = vi.fn()

export const mockAnalyserNode = {
  fftSize: 32768,
  getFloatTimeDomainData: mockGetFloatTimeDomainData,
  connect: mockConnect,
}

// Browser defaults, so a setting the code forgets shows up in the tests.
const BIQUAD_DEFAULTS = { type: 'lowpass' as BiquadFilterType, frequency: 350, q: 1 }

export const mockBiquadFilterNode = {
  type: BIQUAD_DEFAULTS.type,
  frequency: { value: BIQUAD_DEFAULTS.frequency },
  Q: { value: BIQUAD_DEFAULTS.q },
  connect: vi.fn((destination: unknown) => destination),
}

export const mockMediaStreamSource = { connect: vi.fn((destination: unknown) => destination) }

export const mockAudioContext = {
  state: 'running' as AudioContextState,
  sampleRate: 44100,
  createAnalyser: vi.fn(() => mockAnalyserNode),
  createBiquadFilter: vi.fn(() => mockBiquadFilterNode),
  createMediaStreamSource: vi.fn(() => mockMediaStreamSource),
  resume: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
}

const mockTrack = Object.assign(new EventTarget(), { stop: vi.fn() })
export const mockMediaStream = {
  getTracks: vi.fn(() => [mockTrack]),
}

vi.stubGlobal(
  'AudioContext',
  vi.fn(function () {
    return mockAudioContext
  }),
)
// Intentionally non-invoking: the stub returns an ID but never calls the callback,
// so the rAF loop body is not exercised in unit tests (isolation by design).
vi.stubGlobal(
  'requestAnimationFrame',
  vi.fn(() => 1),
)
vi.stubGlobal('cancelAnimationFrame', vi.fn())

// jsdom stamps events with the wall clock; browsers use the clock of performance.now().
Object.defineProperty(Event.prototype, 'timeStamp', {
  configurable: true,
  get: () => performance.now(),
})

// jsdom has no layout, so it doesn't implement this.
Element.prototype.scrollIntoView = vi.fn()

Object.defineProperty(global.navigator, 'mediaDevices', {
  value: { getUserMedia: vi.fn().mockResolvedValue(mockMediaStream) },
  writable: true,
})

beforeEach(() => {
  vi.clearAllMocks()
  // The selected tab lives in the URL, which would otherwise carry into the next test.
  window.history.replaceState(null, '', '/')
  mockBiquadFilterNode.type = BIQUAD_DEFAULTS.type
  mockBiquadFilterNode.frequency.value = BIQUAD_DEFAULTS.frequency
  mockBiquadFilterNode.Q.value = BIQUAD_DEFAULTS.q
  mockGetFloatTimeDomainData.mockImplementation((array: Float32Array) => array.fill(0))
  ;(global.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(
    mockMediaStream,
  )
})
