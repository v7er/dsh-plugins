import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildOpening, parseOpening } from './knowledge-persistence.ts'

test('saved Knowledge state restores layout and drops malformed drafts', () => {
  const parsed = parseOpening(JSON.stringify({
    paths: ['Daily/2026-12-10.md', 7, 'Notes.md'],
    active: 'Notes.md',
    collapsed: ['topics', 3],
    query: 'speak',
    chatOpen: true,
    drafts: {
      'Notes.md': { content: 'draft', savedContent: 'saved' },
      'bad.md': { content: 9, savedContent: 'saved' },
      'missing.md': 'nope',
    },
  }))
  assert.deepEqual(parsed.paths, ['Daily/2026-12-10.md', 'Notes.md'])
  assert.equal(parsed.active, 'Notes.md')
  assert.deepEqual(parsed.collapsed, ['topics'])
  assert.equal(parsed.query, 'speak')
  assert.equal(parsed.chatOpen, true)
  assert.deepEqual(parsed.drafts, { 'Notes.md': { content: 'draft', savedContent: 'saved' } })
  assert.deepEqual(parseOpening('{').paths, [])
  assert.equal(parseOpening(null).chatOpen, undefined)
})

test('Knowledge snapshot stores unsaved drafts only and keeps every tab', () => {
  const tabs = Array.from({ length: 9 }, (_, index) => ({
    path: `note-${index}.md`,
    content: index === 0 ? 'unsaved' : 'saved',
    savedContent: 'saved',
    loading: false,
  }))
  const built = buildOpening({ tabs, active: 'note-0.md', collapsed: new Set(['topics']), query: 'hey', chatOpen: false })
  assert.equal(built.paths.length, 9)
  assert.deepEqual(built.drafts, { 'note-0.md': { content: 'unsaved', savedContent: 'saved' } })
  assert.equal(built.active, 'note-0.md')
  assert.deepEqual(built.collapsed, ['topics'])
  assert.equal(built.chatOpen, false)
})
