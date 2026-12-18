import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAudioDevicePrefs } from './audio-devices.ts'

test('audio device preferences keep only stored string device ids', () => {
  assert.deepEqual(parseAudioDevicePrefs(null), { inputId: '', outputId: '' })
  assert.deepEqual(parseAudioDevicePrefs('{"inputId":"mic-1","outputId":"speaker-1"}'), { inputId: 'mic-1', outputId: 'speaker-1' })
  assert.deepEqual(parseAudioDevicePrefs('{"inputId":"mic-1","outputId":4}'), { inputId: 'mic-1', outputId: '' })
  assert.deepEqual(parseAudioDevicePrefs('not json'), { inputId: '', outputId: '' })
})
