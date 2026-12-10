import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertRelative } from '../index.ts'

test('accepts a normal vault-relative note path', () => {
  assert.equal(assertRelative('Projects/Idea.md'), 'Projects/Idea.md')
  assert.equal(assertRelative('/Daily/2026-12-09.md'), 'Daily/2026-12-09.md')
})

test('rejects traversal, hidden paths, and empty paths', () => {
  assert.throws(() => assertRelative('../outside.md'), /escapes/)
  assert.throws(() => assertRelative('notes/../../outside.md'), /escapes/)
  assert.throws(() => assertRelative('.git/config'), /Hidden/)
  assert.throws(() => assertRelative(''), /required/)
})
