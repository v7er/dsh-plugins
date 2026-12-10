import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFileTree, rangeKeys } from './git-file-tree.ts'
import { parseRefs, parseStatusZ, safeJoin, withinRoot } from './git-tree.ts'

test('porcelain -z keeps modified, added, deleted, and untracked paths', () => {
  const map = parseStatusZ(' M src/a.ts\0A  src/b.ts\0 D old.txt\0?? new.md\0')
  assert.deepEqual([...map], [['src/a.ts', 'M'], ['src/b.ts', 'A'], ['old.txt', 'D'], ['new.md', '?']])
})

test('a rename consumes its reversed source record', () => {
  const map = parseStatusZ('R  src/new.ts\0src/old.ts\0 M after.ts\0')
  assert.deepEqual([...map], [['src/new.ts', 'R'], ['after.ts', 'M']])
})

test('ignored and unmodified records produce no row', () => {
  assert.equal(parseStatusZ('!! build/out.js\0').size, 0)
})

test('safeJoin refuses absolute, parent, and sibling-prefix paths', () => {
  const root = '/repo'
  assert.equal(safeJoin(root, ''), '/repo')
  assert.equal(safeJoin(root, 'src/a.ts'), '/repo/src/a.ts')
  assert.equal(safeJoin(root, '../etc/passwd'), undefined)
  assert.equal(safeJoin(root, 'src/../../etc'), undefined)
  assert.equal(safeJoin(root, '/etc/passwd'), undefined)
  assert.equal(safeJoin(root, 'C:\\Windows'), undefined)
  assert.equal(safeJoin(root, 'a\0b'), undefined)
})

test('withinRoot rejects the sibling-prefix escape', () => {
  assert.equal(withinRoot('/repo', '/repo/src/a.ts'), true)
  assert.equal(withinRoot('/repo', '/repository/a.ts'), false)
  assert.equal(withinRoot('/repo', '/repo'), true)
})

test('refs group by commit, keep their kind, and skip a remote HEAD symref', () => {
  const refs = parseRefs([
    'aaa refs/heads/main ',
    'bbb refs/remotes/origin refs/remotes/origin/main',
    'bbb refs/remotes/origin/main ',
    'aaa refs/tags/v1 ',
    'aaa refs/notes/commits ',
  ].join('\n'))
  assert.deepEqual([...refs], [
    ['aaa', [{ name: 'main', kind: 'branch' }, { name: 'v1', kind: 'tag' }]],
    ['bbb', [{ name: 'origin/main', kind: 'remote' }]],
  ])
})

test('tree groups folders before files, nests, and keeps a duplicate once', () => {
  const tree = buildFileTree(['src/b.ts', 'src/a/z.ts', 'README.md', 'src/b.ts', 'lib/x.ts'])
  assert.deepEqual(tree.map((node) => [node.name, node.kind]), [['lib', 'dir'], ['src', 'dir'], ['README.md', 'file']])
  const src = tree.find((node) => node.name === 'src')
  assert.deepEqual(src?.children.map((node) => [node.name, node.kind]), [['a', 'dir'], ['b.ts', 'file']])
  assert.equal(src?.children[0]?.children[0]?.path, 'src/a/z.ts')
  assert.equal(tree.find((node) => node.name === 'README.md')?.children.length, 0)
})

test('shift range is inclusive and direction-free', () => {
  const keys = ['a', 'b', 'c', 'd']
  assert.deepEqual(rangeKeys(keys, 'b', 'd'), ['b', 'c', 'd'])
  assert.deepEqual(rangeKeys(keys, 'd', 'b'), ['b', 'c', 'd'])
  assert.equal(rangeKeys(keys, 'x', 'b'), null)
})
