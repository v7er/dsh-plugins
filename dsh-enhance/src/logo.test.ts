import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeLogo, logoFileName, LOGO_MAX } from './logo.ts'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('decodes a real PNG data URL', () => {
  const logo = decodeLogo(png)
  assert.equal(logo.ext, 'png')
  assert.equal(logo.bytes.length, 70)
})

test('rejects a data URL whose bytes are another type', () => {
  assert.throws(() => decodeLogo('data:image/png;base64,aGVsbG8='), /does not match/)
})

test('rejects unsupported types and oversized payloads', () => {
  assert.throws(() => decodeLogo('data:text/html;base64,PHNjcmlwdD4='), /unsupported/)
  const huge = 'data:image/png;base64,' + Buffer.alloc(LOGO_MAX + 1).toString('base64')
  assert.throws(() => decodeLogo(huge), /larger than 2 MB/)
})

test('file stem is stable and safe', () => {
  const stem = logoFileName('/Users/me/project one')
  assert.match(stem, /^[a-f0-9]{16}$/)
  assert.equal(stem, logoFileName('/Users/me/project one'))
  assert.notEqual(stem, logoFileName('/Users/me/project two'))
})
