import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

test('grep searches only the changed files, by literal and case-insensitively', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-git-grep-'))
  try {
    execFileSync('git', ['init', '-q'], { cwd: root })
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: root })
    execFileSync('git', ['config', 'user.name', 'T'], { cwd: root })
    writeFileSync(join(root, 'changed.txt'), 'alpha\nbeta\n')
    writeFileSync(join(root, 'untouched.txt'), 'needle in a haystack\n')
    execFileSync('git', ['add', '.'], { cwd: root })
    execFileSync('git', ['commit', '-qm', 'one'], { cwd: root })
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    writeFileSync(join(root, 'changed.txt'), 'alpha\nbeta\nGamma\n')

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

    const base = '?op=grep&cwd=' + encodeURIComponent(root)
    const working = await call(route!, 'GET', base + '&rev=current&q=gamma')
    assert.equal(working.status, 200)
    assert.deepEqual(working.data.hits, [{ path: 'changed.txt', line: 3, text: 'Gamma' }])

    const untouched = await call(route!, 'GET', base + '&rev=current&q=needle')
    assert.deepEqual(untouched.data.hits, [])

    // The committed revision reads the file as it was, not the working tree.
    const committed = await call(route!, 'GET', base + '&rev=' + head + '&q=gamma')
    assert.deepEqual(committed.data.hits, [])

    const empty = await call(route!, 'GET', base + '&rev=current&q=%20')
    assert.deepEqual(empty.data.hits, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
