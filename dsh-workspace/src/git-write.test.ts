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

test('writing an edited file respects mtime, size, and the repository root', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-git-write-'))
  const file = join(root, 'note.txt')
  try {
    execFileSync('git', ['init', '-q'], { cwd: root })
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: root })
    execFileSync('git', ['config', 'user.name', 'T'], { cwd: root })
    writeFileSync(file, 'one\n')
    execFileSync('git', ['add', 'note.txt'], { cwd: root })
    execFileSync('git', ['commit', '-qm', 'one'], { cwd: root })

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
