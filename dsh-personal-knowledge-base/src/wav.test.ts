import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeWav } from './wav.ts'

test('WAV encoder writes canonical 16 kHz mono PCM16 header and samples', () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -0.5]), 16000)
  const view = new DataView(wav)
  const ascii = (offset: number, length: number): string => String.fromCharCode(...new Uint8Array(wav.slice(offset, offset + length)))
  assert.equal(ascii(0, 4), 'RIFF')
  assert.equal(ascii(8, 4), 'WAVE')
  assert.equal(ascii(36, 4), 'data')
  assert.equal(view.getUint16(20, true), 1)
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16000)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(view.getUint32(40, true), 6)
  assert.equal(wav.byteLength, 50)
  assert.equal(view.getInt16(44, true), 0)
})
