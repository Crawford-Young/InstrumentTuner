import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SAMPLE_RATE = 44100
const BITS_PER_SAMPLE = 16
const HEADER_BYTES = 44
const AMPLITUDE = 0.5
const MAX_INT16 = 32767

// Writes a mono 16-bit PCM sine wave to a temp file and returns its path, for
// Chromium's --use-file-for-fake-audio-capture (it loops the file).
export function writeSineWav(frequencyHz: number, seconds: number): string {
  const samples = Math.round(SAMPLE_RATE * seconds)
  const dataBytes = samples * (BITS_PER_SAMPLE / 8)
  const buffer = Buffer.alloc(HEADER_BYTES + dataBytes)

  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(HEADER_BYTES - 8 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16) // fmt chunk size
  buffer.writeUInt16LE(1, 20) // PCM
  buffer.writeUInt16LE(1, 22) // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24)
  buffer.writeUInt32LE(SAMPLE_RATE * (BITS_PER_SAMPLE / 8), 28)
  buffer.writeUInt16LE(BITS_PER_SAMPLE / 8, 32)
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)

  for (let i = 0; i < samples; i++) {
    const value = Math.sin((2 * Math.PI * frequencyHz * i) / SAMPLE_RATE) * AMPLITUDE
    buffer.writeInt16LE(Math.round(value * MAX_INT16), HEADER_BYTES + i * 2)
  }

  const path = join(tmpdir(), `tuner-e2e-sine-${frequencyHz}hz.wav`)
  writeFileSync(path, buffer)
  return path
}
