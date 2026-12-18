import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePins, orderPinnedModels } from './model-pins.ts'

test('pinned models sort first inside their provider, others keep their order', () => {
  const models = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  assert.deepEqual(orderPinnedModels(models, 'cc', ['cc/c', 'cc/a']).map((m) => m.id), ['c', 'a', 'b'])
  assert.deepEqual(orderPinnedModels(models, 'cc', []).map((m) => m.id), ['a', 'b', 'c'])
  // A pin for another provider never reorders this one.
  assert.deepEqual(orderPinnedModels(models, 'cc', ['other/a']).map((m) => m.id), ['a', 'b', 'c'])
})

test('pins reject empty, non-string and malformed entries', () => {
  assert.deepEqual(normalizePins(['cc/a', 'cc/a', '', 'nope', 42, null, ' cc/b ']), ['cc/a', 'cc/b'])
  assert.deepEqual(normalizePins('cc/a'), [])
})
