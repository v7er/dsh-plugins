/**
 * Runtime check without the Harness: mount the Host half on a stub context and
 * drive the board and act routes. Run: node runtime-check.mjs
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const configPath = join(here, 'config.json')
const dbDir = mkdtempSync(join(tmpdir(), 'dsh-fashlight-db-'))
process.env.DSH_FASHLIGHT_DB = join(dbDir, 'check.db')
const repoPath = mkdtempSync(join(tmpdir(), 'dsh-fashlight-repo-'))
execFileSync('git', ['init', repoPath])
let original
try {
  original = readFileSync(configPath, 'utf8')
} catch {
  original = undefined
}

const { apply } = await import('./index.ts')
const routes = new Map()
const ctx = {
  effect(fn) {
    return fn()
  },
  get() {
    return undefined
  },
  on() {
    return () => {}
  },
  tools: {
    register() {},
  },
  provide() {},
  inject(_deps, cb) {
    cb({ effect: (fn) => fn(), commands: { register: () => () => {} } })
  },
  webServer: {
    register(route) {
      routes.set(route.path, route.handler)
      return () => routes.delete(route.path)
    },
  },
}

apply(ctx, {})
assert.ok(routes.has('/dsh-fashlight/board'), 'board route registered')
assert.ok(routes.has('/dsh-fashlight/act'), 'act route registered')
assert.equal(routes.has('/dsh-fashlight/connect'), false, 'no connect route')

const call = (path, method, body) => new Promise((resolve, reject) => {
  const res = {
    writeHead(status) {
      this.status = status
    },
    end(data) {
      resolve({ status: this.status, body: JSON.parse(data) })
    },
  }
  const req = {
    method,
    on(event, listener) {
      if (event === 'data' && body !== undefined) listener(JSON.stringify(body))
      if (event === 'end') listener()
      return req
    },
  }
  Promise.resolve(routes.get(path)(req, res)).catch(reject)
})

const boardOf = async () => (await call('/dsh-fashlight/board', 'GET')).body
const act = async body => (await call('/dsh-fashlight/act', 'POST', body)).body

try {
  await new Promise(resolve => setTimeout(resolve, 300))

  const board = await boardOf()
  assert.ok(Array.isArray(board.tasks), 'tasks is an array')
  assert.ok(Array.isArray(board.cycles), 'cycles is an array')
  assert.ok(Array.isArray(board.projects), 'projects is an array')
  assert.ok(Array.isArray(board.boards), 'boards is an array')
  assert.equal('connections' in board, false, 'no connection payload')
  assert.equal(typeof board.config.promptTemplate, 'string')

  // Workspaces are plain directories on a board, no remote project id.
  const before = board.boards[0].workspaces.length
  const added = await act({ op: 'addWorkspace', workspace: { path: repoPath } })
  assert.equal(added.ok, true)
  assert.equal(added.config.boards[0].workspaces.length, before + 1)
  const workspace = added.config.boards[0].workspaces.at(-1)
  assert.equal(workspace.path, repoPath)

  const duplicate = await act({ op: 'addWorkspace', workspace: { path: repoPath } })
  assert.equal(duplicate.ok, false)
  assert.match(duplicate.error, /already a workspace/)

  const missingPath = await act({ op: 'addWorkspace', workspace: { path: '' } })
  assert.equal(missingPath.ok, false)
  assert.match(missingPath.error, /Choose a directory/)

  // Projects and cycles are local rows.
  const project = await act({ op: 'createProject', project: { name: 'Arcade' } })
  assert.equal(project.ok, true)
  assert.equal(project.project.name, 'Arcade')

  const cyc = await act({ op: 'createCycle', cycle: { name: 'Cycle 1', startsAt: '2026-01-01', endsAt: '2026-01-14' } })
  assert.equal(cyc.ok, true)
  assert.equal(cyc.cycle.state, 'idle')

  const issue = await act({
    op: 'createTask',
    task: {
      boardId: added.config.boards[0].id,
      title: 'Fix arcade leaderboard',
      description: 'Sort descending.',
      projectId: project.project.id,
      workspaceId: workspace.id,
      cycle: { id: cyc.cycle.id, name: cyc.cycle.name },
      labels: ['arcade', ' '],
    },
  })
  assert.equal(issue.ok, true)
  const created = (await boardOf()).tasks.find(task => task.id === issue.id)
  assert.equal(created.identifier, 'F-1')
  assert.equal(created.status, 'pending_approval')
  assert.equal(created.project_id, project.project.id)
  assert.deepEqual(created.labels, ['arcade'])
  assert.equal(created.cycle_id, cyc.cycle.id)

  assert.equal((await act({ op: 'approve', id: issue.id })).task.status, 'todo')

  const fields = await act({
    op: 'updateTaskFields',
    task: { id: issue.id, estimate: 3 },
  })
  assert.equal(fields.ok, true)
  assert.equal(fields.task.estimate, 3)

  assert.equal((await act({ op: 'move', id: issue.id, status: 'done' })).ok, true)

  // Removing a project keeps its issues and unfiles them.
  const removed = await act({ op: 'removeProject', id: project.project.id })
  assert.equal(removed.ok, true)
  assert.equal((await boardOf()).tasks.find(task => task.id === issue.id).project_id, '')

  const bad = await act({ op: 'move', id: 'missing', status: 'done' })
  assert.equal(bad.ok, false)
  assert.match(bad.error, /task not found/)

  const badCycle = await act({ op: 'updateCycle', cycle: { id: 'missing', name: 'x' } })
  assert.equal(badCycle.ok, false)
  assert.match(badCycle.error, /cycle not found/)

  const noSync = await act({ op: 'sync' })
  assert.equal(noSync.ok, false)
  assert.match(noSync.error, /unknown op/)

  // Realtime: the events route holds the response open and a write pushes a frame.
  const frames = []
  const sseRes = {
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    write(chunk) {
      frames.push(chunk)
    },
    end() {},
  }
  routes.get('/dsh-fashlight/events')({ on() {} }, sseRes)
  assert.equal(sseRes.status, 200)
  assert.match(sseRes.headers['content-type'], /text\/event-stream/)
  await act({ op: 'createProject', project: { name: 'SSE' } })
  await new Promise(resolve => setTimeout(resolve, 120))
  assert.ok(frames.some(chunk => chunk.includes('data: changed')), 'SSE pushed a change')

  console.log('dsh-fashlight runtime-check: ok')
} finally {
  rmSync(repoPath, { recursive: true, force: true })
  rmSync(dbDir, { recursive: true, force: true })
  if (original === undefined) rmSync(configPath, { force: true })
  else writeFileSync(configPath, original)
  process.exit(0)
}
