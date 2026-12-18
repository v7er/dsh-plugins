import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CHATBAR_DEFAULT_WIDTH,
  CHATBAR_MAX_WIDTH,
  CHATBAR_MIN_WIDTH,
  clampChatbarWidth,
  storedChatbarWidth,
} from './chatbar-width.ts'

test('chatbar width reads stored values and clamps to the shell', () => {
  assert.equal(storedChatbarWidth(null), CHATBAR_DEFAULT_WIDTH)
  assert.equal(storedChatbarWidth('500'), 500)
  assert.equal(storedChatbarWidth('nope'), CHATBAR_DEFAULT_WIDTH)
  assert.equal(storedChatbarWidth('20'), CHATBAR_MIN_WIDTH)
  assert.equal(storedChatbarWidth('9000'), CHATBAR_MAX_WIDTH)
  assert.equal(clampChatbarWidth(500, 900), 480)
  assert.equal(clampChatbarWidth(400, 500), CHATBAR_MIN_WIDTH)
  assert.equal(clampChatbarWidth(900, 2000), CHATBAR_MAX_WIDTH)
  assert.equal(clampChatbarWidth(Number.NaN, 900), CHATBAR_DEFAULT_WIDTH)
})
