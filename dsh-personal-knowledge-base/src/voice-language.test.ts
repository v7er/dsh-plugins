import assert from 'node:assert/strict'
import { test } from 'node:test'
import { storedVoiceLanguage } from './voice-language.ts'

test('voice language keeps explicit choices and defaults everything else to auto', () => {
  assert.equal(storedVoiceLanguage('vi'), 'vi')
  assert.equal(storedVoiceLanguage('en'), 'en')
  assert.equal(storedVoiceLanguage('auto'), 'auto')
  assert.equal(storedVoiceLanguage('fr'), 'auto')
  assert.equal(storedVoiceLanguage(null), 'auto')
})
