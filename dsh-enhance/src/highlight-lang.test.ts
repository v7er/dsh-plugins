import test from 'node:test'
import assert from 'node:assert/strict'
import { languageForPath } from './highlight-lang.ts'

test('language comes from the file name first, then the extension', () => {
  assert.equal(languageForPath('src/App.tsx'), 'tsx')
  assert.equal(languageForPath('Dockerfile'), 'docker')
  assert.equal(languageForPath('scripts/../Makefile'), 'make')
  assert.equal(languageForPath('a/b/c.yml'), 'yaml')
  assert.equal(languageForPath('src/main.rs'), 'rust')
  assert.equal(languageForPath('no-extension'), undefined)
  assert.equal(languageForPath('.gitignore'), 'gitignore')
  assert.equal(languageForPath('weird.zzz'), 'zzz')
})
