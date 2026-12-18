import assert from 'node:assert/strict'
import { test } from 'node:test'
import { treeKeyAction, type TreeKeyItem } from './tree-keys.ts'

const items: TreeKeyItem[] = [
  { path: 'Daily', parent: '', isDir: true, open: true },
  { path: 'Daily/2026-12-10.md', parent: 'Daily', isDir: false, open: false },
  { path: 'topics', parent: '', isDir: true, open: false },
  { path: 'Notes.md', parent: '', isDir: false, open: false },
]

test('tree arrow keys move across visible rows and expand or collapse folders', () => {
  assert.deepEqual(treeKeyAction('ArrowDown', items, 0), { type: 'focus', index: 1 })
  assert.deepEqual(treeKeyAction('ArrowUp', items, 1), { type: 'focus', index: 0 })
  assert.deepEqual(treeKeyAction('Home', items, 3), { type: 'focus', index: 0 })
  assert.deepEqual(treeKeyAction('End', items, 0), { type: 'focus', index: 3 })
  assert.equal(treeKeyAction('ArrowDown', items, 3), null)
  assert.equal(treeKeyAction('ArrowUp', items, 0), null)
  assert.deepEqual(treeKeyAction('ArrowRight', items, 0), { type: 'focus', index: 1 })
  assert.deepEqual(treeKeyAction('ArrowRight', items, 2), { type: 'toggle', path: 'topics' })
  assert.deepEqual(treeKeyAction('ArrowLeft', items, 0), { type: 'toggle', path: 'Daily' })
  assert.deepEqual(treeKeyAction('ArrowLeft', items, 1), { type: 'focus', index: 0 })
  assert.equal(treeKeyAction('ArrowLeft', items, 3), null)
  assert.equal(treeKeyAction('ArrowRight', items, 3), null)
})

test('tree delete keys ask to remove the focused entry', () => {
  assert.deepEqual(treeKeyAction('Delete', items, 1), { type: 'delete', path: 'Daily/2026-12-10.md', isDir: false })
  assert.deepEqual(treeKeyAction('Backspace', items, 2), { type: 'delete', path: 'topics', isDir: true })
})
