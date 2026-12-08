import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFlowReview, MAX_REVIEW_BODY } from './flow-review.ts'
import type { FlowSnapshot } from './flow-graph.ts'

function location(turn: number, step: number) {
  return { kind: 'step', turn: { turn }, step: { step } }
}

function snapshot(nodes: FlowSnapshot['eventNodes'], locations: ReadonlyMap<number, { kind: string; turn: { turn: number }; step: { step: number } }>): FlowSnapshot {
  return {
    eventNodes: nodes,
    eventLocations: locations as FlowSnapshot['eventLocations'],
    requests: [],
    partial: null,
    runningCalls: [],
  }
}

test('write and edit produce one file item per path with captured text', () => {
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'w', name: 'write',
      args: { file_path: '/repo/src/a.ts', content: 'export const a = 1' },
      call: { argsRaw: JSON.stringify({ file_path: '/repo/src/a.ts', content: 'export const a = 1' }) },
      content: [], isError: false, subCalls: [],
    },
    {
      kind: 'tool-result', seq: 2, callId: 'e', name: 'edit',
      args: { file_path: '/repo/src/a.ts', old_string: 'a = 1', new_string: 'a = 2' },
      call: { argsRaw: JSON.stringify({ file_path: '/repo/src/a.ts', old_string: 'a = 1', new_string: 'a = 2' }) },
      content: [], isError: false, subCalls: [],
    },
    {
      kind: 'tool-result', seq: 3, callId: 'r', name: 'read',
      args: { file_path: '/repo/src/read-only.ts' },
      call: { argsRaw: '{"file_path":"/repo/src/read-only.ts"}' },
      content: [], isError: false, subCalls: [],
    },
  ], new Map([
    [1, location(1, 1)],
    [2, location(1, 1)],
    [3, location(1, 1)],
  ])))

  assert.equal(review.fileCount, 1)
  const [file] = review.turns[0].files
  assert.equal(file.path, '/repo/src/a.ts')
  assert.equal(file.name, 'a.ts')
  assert.equal(file.dir, '/repo/src')
  assert.equal(file.change, 'edit')
  assert.equal(file.count, 2)
  assert.equal(file.body, '- a = 1\n+ a = 2')
})

test('images are collected from tool results and messages, deduplicated per turn', () => {
  const attachment = { attachmentId: 'img_1', mediaType: 'image/png', bytes: 12, width: 4, height: 4, name: 'shot.png' }
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'i', name: 'read_image',
      args: { file_path: '/tmp/shot.png' },
      call: { argsRaw: '{"file_path":"/tmp/shot.png"}' },
      content: [{ type: 'text', text: 'read' }, { type: 'image', attachment }],
      isError: false, subCalls: [],
    },
    {
      kind: 'user', seq: 2, turn: 1, content: [{ type: 'image', attachment }],
    },
  ], new Map([
    [1, location(1, 1)],
    [2, location(1, 2)],
  ])))

  assert.equal(review.imageCount, 1)
  assert.equal(review.turns[0].images[0].name, 'shot.png')
  assert.equal(review.turns[0].images[0].tool, 'read_image')
})

test('oldest turn comes last and unrelated tools are ignored', () => {
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'w1', name: 'write',
      args: { path: '/a.txt', content: 'one' }, call: null, content: [], isError: false, subCalls: [],
    },
    {
      kind: 'tool-result', seq: 2, callId: 'b', name: 'bash',
      args: { command: 'rm /a.txt' }, call: null, content: [], isError: false, subCalls: [],
    },
    {
      kind: 'tool-result', seq: 3, callId: 'w2', name: 'write',
      args: { path: '/b.txt', content: 'two' }, call: null, content: [], isError: false, subCalls: [],
    },
  ], new Map([
    [1, location(1, 1)],
    [2, location(2, 1)],
    [3, location(2, 1)],
  ])))

  assert.deepEqual(review.turns.map((turn) => turn.turn), [2, 1])
  assert.deepEqual(review.turns[0].files.map((file) => file.path), ['/b.txt'])
  assert.deepEqual(review.turns[1].files.map((file) => file.path), ['/a.txt'])
})

test('an empty write keeps an empty preview instead of the tool result', () => {
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'w', name: 'write',
      args: { file_path: '/empty.txt', content: '' },
      call: { argsRaw: '{"file_path":"/empty.txt","content":""}' },
      content: [{ type: 'text', text: 'wrote 0 bytes' }], isError: false, subCalls: [],
    },
  ], new Map([[1, location(1, 1)]])))

  assert.equal(review.turns[0].files[0].body, '')
})

test('a very large write is capped and marked truncated', () => {
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'w', name: 'write',
      args: { file_path: '/big.txt', content: 'x'.repeat(MAX_REVIEW_BODY + 5) },
      call: null, content: [], isError: false, subCalls: [],
    },
  ], new Map([[1, location(1, 1)]])))

  const [file] = review.turns[0].files
  assert.equal(file.body.length, MAX_REVIEW_BODY)
  assert.equal(file.truncated, true)
})

test('apply_patch lists every patched file and keeps the patch body', () => {
  const patch = '*** Begin Patch\n*** Update File: /repo/x.ts\n@@\n-a\n+b\n*** Add File: /repo/y.ts\n+new\n*** End Patch'
  const review = buildFlowReview(snapshot([
    {
      kind: 'tool-result', seq: 1, callId: 'p', name: 'apply_patch',
      args: { input: patch }, call: null, content: [], isError: false, subCalls: [],
    },
  ], new Map([[1, location(1, 1)]])))

  assert.deepEqual(review.turns[0].files.map((file) => file.path), ['/repo/x.ts', '/repo/y.ts'])
  assert.equal(review.turns[0].files[0].change, 'patch')
  assert.equal(review.turns[0].files[0].body, patch)
})
