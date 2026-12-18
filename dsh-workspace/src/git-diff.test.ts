import test from 'node:test'
import assert from 'node:assert/strict'
import { addedLines, diffSides, parseUnifiedDiff } from './git-diff.ts'
import { parseNameStatusZ, parseNumstatZ } from './git-tree.ts'

test('diff rows carry old and new line numbers across hunks', () => {
  const rows = parseUnifiedDiff([
    'diff --git a/a.ts b/a.ts',
    'index 111..222 100644',
    '--- a/a.ts',
    '+++ b/a.ts',
    '@@ -10,3 +10,3 @@ function x()',
    ' context',
    '-old',
    '+new',
    ' tail',
  ].join('\n'))
  assert.deepEqual(rows.map((row) => [row.kind, row.oldNo, row.newNo]), [
    ['meta', null, null],
    ['meta', null, null],
    ['meta', null, null],
    ['meta', null, null],
    ['hunk', null, null],
    ['context', 10, 10],
    ['del', 11, null],
    ['add', null, 11],
    ['context', 12, 12],
  ])
  assert.equal(rows[6].text, 'old')
  assert.equal(rows[7].text, 'new')
})

test('a second hunk restarts both counters', () => {
  const rows = parseUnifiedDiff('@@ -1,1 +1,1 @@\n-a\n+b\n@@ -40,1 +50,1 @@\n-c\n+d\n')
  assert.deepEqual(rows.filter((row) => row.kind !== 'hunk').map((row) => [row.oldNo, row.newNo]), [
    [1, null], [null, 1], [40, null], [null, 50],
  ])
})

test('name-status -z reads renames in source-then-target order', () => {
  assert.deepEqual(parseNameStatusZ('M\0src/a.ts\0R100\0old.ts\0new.ts\0D\0gone.ts\0'), [
    { path: 'src/a.ts', status: 'M' },
    { path: 'new.ts', oldPath: 'old.ts', status: 'R' },
    { path: 'gone.ts', status: 'D' },
  ])
})

test('numstat -z reads counts, binary dashes, and rename pairs', () => {
  const map = parseNumstatZ('3\t1\tsrc/a.ts\0-\t-\timg.png\0')
  assert.deepEqual(map.get('src/a.ts'), { additions: 3, deletions: 1 })
  assert.deepEqual(map.get('img.png'), { additions: null, deletions: null })
  const rename = parseNumstatZ('2\t0\t\0old.ts\0new.ts\0')
  assert.deepEqual(rename.get('new.ts'), { additions: 2, deletions: 0 })
  assert.equal(rename.has('old.ts'), false)
})

test('diff sides map context and their own lines', () => {
  const rows = parseUnifiedDiff('@@ -1,3 +1,3 @@\n a\n-b\n+c\n d\n')
  const sides = diffSides(rows)
  assert.deepEqual(sides.next.lines, ['a', 'c', 'd'])
  assert.deepEqual(sides.old.lines, ['a', 'b', 'd'])
  assert.deepEqual([...sides.next.rowLine], [[1, 0], [3, 1], [4, 2]])
  assert.deepEqual([...sides.old.rowLine], [[1, 0], [2, 1], [4, 2]])
})

test('added lines are occurrence-matched against the original', () => {
  assert.deepEqual(addedLines('a\nb\na\n', 'a\nb\na\nc\n'), [false, false, false, true, false])
  assert.deepEqual(addedLines('a\nb\n', 'x\na\nb\n'), [true, false, false, false])
  assert.deepEqual(addedLines('x\n', 'y\n'), [true, false])
})
