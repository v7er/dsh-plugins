import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from './index.ts'

type Handler = (req: any, res: any) => Promise<void>

/** Run one route with a JSON body, the way the Web server does. */
async function call(handler: Handler, method: string, url: string, body?: object) {
  const req: any = method === 'POST'
    ? Object.assign(Readable.from([JSON.stringify(body ?? {})]), { method, url })
    : { method, url }
  let status = 0
  let payload = ''
  const res = {
    writeHead(value: number) { status = value },
    end(value: string) { payload = value },
  }
  await handler(req, res)
  return { status, data: payload === '' ? {} : JSON.parse(payload) }
}

function gitRoute(): Handler {
  const routes = new Map<string, Handler>()
  const scope = {
    effect: (fn: () => unknown) => { fn() },
    commands: { register: () => () => {} },
  }
  const ctx = {
    inject: (_names: string[], fn: (value: typeof scope) => void) => { fn(scope) },
    effect: (fn: () => unknown) => { fn() },
    webServer: { register: (definition: { path: string; handler: Handler }) => {
      routes.set(definition.path, definition.handler)
      return () => {}
    } },
  }
  apply(ctx, {})
  const route = routes.get('/dsh-workspace/git')
  assert.ok(route !== undefined)
  return route!
}

test('writing an edited file respects mtime, size, and the repository root', async () => {  const root = mkdtempSync(join(tmpdir(), 'dsh-git-write-'))
  const file = join(root, 'note.txt')
  try {
    execFileSync('git', ['init', '-q'], { cwd: root })
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: root })
    execFileSync('git', ['config', 'user.name', 'T'], { cwd: root })
    writeFileSync(file, 'one\n')
    execFileSync('git', ['add', 'note.txt'], { cwd: root })
    execFileSync('git', ['commit', '-qm', 'one'], { cwd: root })

    const route = gitRoute()
    const base = '?op=write&cwd=' + encodeURIComponent(root)

    const opened = await call(route!, 'GET', '?op=file&rev=current&cwd=' + encodeURIComponent(root) + '&path=note.txt')
    assert.equal(opened.status, 200)
    const mtime = opened.data.mtime as number

    const saved = await call(route!, 'POST', base, { path: 'note.txt', content: 'two\n', mtime })
    assert.equal(saved.status, 200)
    assert.equal(readFileSync(file, 'utf8'), 'two\n')

    const stale = await call(route!, 'POST', base, { path: 'note.txt', content: 'three\n', mtime })
    assert.equal(stale.status, 400)
    assert.match(String(stale.data.error), /changed on disk/)

    const escape = await call(route!, 'POST', base, { path: '../escape.txt', content: 'x' })
    assert.equal(escape.status, 400)

    const huge = await call(route!, 'POST', base, { path: 'note.txt', content: 'x'.repeat(512 * 1024 + 1) })
    assert.equal(huge.status, 400)
    assert.match(String(huge.data.error), /too large/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('rebase picks remote main and asks when several remotes have one', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-git-rebase-'))
  const remote = join(root, 'origin.git')
  const local = join(root, 'local')
  const note = join(local, 'note.txt')
  try {
    execFileSync('git', ['init', '-q', '--bare', remote])
    execFileSync('git', ['init', '-q', local])
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: local })
    execFileSync('git', ['config', 'user.name', 'T'], { cwd: local })
    writeFileSync(note, 'one\n')
    execFileSync('git', ['add', 'note.txt'], { cwd: local })
    execFileSync('git', ['commit', '-qm', 'one'], { cwd: local })
    execFileSync('git', ['branch', '-M', 'main'], { cwd: local })
    execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: local })
    execFileSync('git', ['push', '-q', '-u', 'origin', 'main'], { cwd: local })
    writeFileSync(note, 'two\n')
    execFileSync('git', ['add', 'note.txt'], { cwd: local })
    execFileSync('git', ['commit', '-qm', 'two'], { cwd: local })
    execFileSync('git', ['push', '-q'], { cwd: local })
    execFileSync('git', ['reset', '-q', '--hard', 'HEAD~1'], { cwd: local })

    const route = gitRoute()
    const base = '?op=rebase&cwd=' + encodeURIComponent(local)
    const auto = await call(route, 'POST', base, {})
    assert.equal(auto.status, 200)
    assert.equal(auto.data.ref, 'origin/main')
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: local, encoding: 'utf8' }).trim()
    const originMain = execFileSync('git', ['rev-parse', 'origin/main'], { cwd: local, encoding: 'utf8' }).trim()
    assert.equal(head, originMain)

    execFileSync('git', ['reset', '-q', '--hard', 'HEAD~1'], { cwd: local })
    execFileSync('git', ['remote', 'add', 'upstream', remote], { cwd: local })
    execFileSync('git', ['fetch', '-q', 'upstream'], { cwd: local })
    const ambiguous = await call(route, 'POST', base, {})
    assert.equal(ambiguous.status, 200)
    assert.equal(ambiguous.data.warning, 'ambiguous')
    assert.deepEqual([...ambiguous.data.targets].sort(), ['origin/main', 'upstream/main'])

    const chosen = await call(route, 'POST', base, { ref: 'origin/main' })
    assert.equal(chosen.status, 200)
    assert.equal(chosen.data.ref, 'origin/main')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
