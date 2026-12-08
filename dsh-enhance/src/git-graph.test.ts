import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph } from './git-graph.ts'

const linear = [
  { hash: 'c', parents: ['b'] },
  { hash: 'b', parents: ['a'] },
  { hash: 'a', parents: [] },
]

test('a linear history stays in one lane', () => {
  const graph = buildGraph(linear)
  assert.deepEqual(graph.nodes.map((node) => node.lane), [0, 0, 0])
  assert.equal(graph.lanes, 1)
  assert.deepEqual(graph.edges.map((edge) => [edge.fromRow, edge.toRow, edge.fromLane, edge.toLane]), [
    [0, 1, 0, 0],
    [1, 2, 0, 0],
  ])
})

test('a merge commit opens a second lane for its second parent', () => {
  const graph = buildGraph([
    { hash: 'merge', parents: ['main', 'topic'] },
    { hash: 'main', parents: ['base'] },
    { hash: 'topic', parents: ['base'] },
    { hash: 'base', parents: [] },
  ])
  assert.deepEqual(graph.nodes.map((node) => node.lane), [0, 0, 1, 0])
  assert.equal(graph.lanes, 2)
  const merge = graph.edges.filter((edge) => edge.fromRow === 0)
  assert.deepEqual(merge.map((edge) => [edge.toRow, edge.toLane]), [[1, 0], [2, 1]])
  // Both branches close on the shared base without a duplicate edge.
  assert.deepEqual(graph.edges.filter((edge) => edge.toRow === 3).map((edge) => edge.fromLane), [0, 1])
})

test('parents outside the window produce no edge', () => {
  const graph = buildGraph([{ hash: 'only', parents: ['missing'] }])
  assert.deepEqual(graph.edges, [])
})

test('deep lanes clamp to the render cap', () => {
  const branches = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const graph = buildGraph([
    { hash: 'merge', parents: branches },
    ...branches.map((hash) => ({ hash, parents: [] })),
  ], 3)
  assert.equal(graph.lanes, 3)
  assert.ok(graph.nodes.every((node) => node.lane < 3))
})
