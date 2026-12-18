import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyContentFor, dailyPathFor } from './features.ts'

const settings = { dailyDir: 'Journal', dailyTemplate: '# {date}\n\n{title}\n', dirIcons: {} }

test('daily notes use a vault-relative date path', () => {
  assert.equal(dailyPathFor(settings, '2026-12-10'), 'Journal/2026-12-10.md')
  assert.equal(dailyPathFor({ ...settings, dailyDir: '' }, '2026-12-10'), '2026-12-10.md')
  assert.equal(dailyPathFor({ ...settings, dailyDir: 'Journal/../Daily' }, '2026-12-10'), 'Daily/2026-12-10.md')
})

test('daily templates replace date and title', () => {
  assert.equal(dailyContentFor(settings, '2026-12-10'), '# 2026-12-10\n\n2026-12-10\n')
})
