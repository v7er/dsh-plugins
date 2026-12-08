/**
 * Self-check for the settings validator. Run: node selftest.mjs
 */
import assert from 'node:assert/strict'
import { normalizeConfig } from './index.ts'

const empty = normalizeConfig({})
assert.deepEqual(empty.boards, [])
assert.equal(empty.promptTemplate, '')

const one = normalizeConfig({
  boards: [{ id: 'b1', name: 'Gamehub', workspaces: [{ id: 'w1', path: '/tmp/gamehub' }] }],
  promptTemplate: 'Work on {identifier}',
})
assert.equal(one.boards.length, 1)
assert.equal(one.boards[0].workspaces[0].name, 'gamehub')
assert.equal(one.boards[0].workspaces[0].baseBranch, '')
assert.equal(one.promptTemplate, 'Work on {identifier}')

// Linear-era fields are ignored, not carried over.
const legacy = normalizeConfig({
  connections: [{ id: 'c1', apiKeyEnv: 'LINEAR_API_KEY' }],
  boards: [{ id: 'b1', connectionId: 'c1', workspaces: [{ id: 'w1', path: '/tmp/a', projectId: 'p1' }] }],
  pollIntervalMs: 60_000,
})
assert.equal('connections' in legacy, false)
assert.equal('connectionId' in legacy.boards[0], false)
assert.equal('projectId' in legacy.boards[0].workspaces[0], false)

assert.throws(() => normalizeConfig({ boards: [{ id: 'b', workspaces: [{ id: 'w' }] }] }), /needs a directory/)
assert.throws(() => normalizeConfig({
  boards: [{ id: 'b', workspaces: [{ id: 'w1', path: '/tmp/a' }, { id: 'w1', path: '/tmp/b' }] }],
}), /used twice/)
assert.throws(() => normalizeConfig({
  boards: [{ id: 'b', workspaces: [] }, { id: 'b', workspaces: [] }],
}), /used twice/)

console.log('dsh-fashlight selftest: ok')
