import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph, graphSelectionEdges } from './git-graph.ts'

const linear = [
  { hash: 'c', parents: ['b'] },
  { hash: 'b', parents: ['a'] },
  { hash: 'a', parents: [] },
]

const merge = [
  { hash: 'merge', parents: ['main', 'topic'] },
  { hash: 'main', parents: ['base'] },
  { hash: 'topic', parents: ['base'] },
  { hash: 'base', parents: [] },
]

test('selected commit highlights its parent chain', () => {
  const graph = buildGraph(linear)
  assert.deepEqual(
    [...(graphSelectionEdges(graph, 'b') ?? [])],
    ['1:2'],
  )
})

test('selected merge commit keeps every branch in its path', () => {
  const graph = buildGraph(merge)
  assert.deepEqual(
    [...(graphSelectionEdges(graph, 'merge') ?? [])].sort(),
    ['0:1', '0:2', '1:3'].sort(),
  )
})

test('no selection leaves every edge unfocused', () => {
  assert.equal(graphSelectionEdges(buildGraph(linear), null), undefined)
  assert.equal(graphSelectionEdges(buildGraph(linear), 'missing'), undefined)
})
