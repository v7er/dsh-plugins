/**
 * tldraw Host half: board storage for the browser halves.
 *
 * A board is one opaque tldraw snapshot. The left-sidebar canvas keeps the
 * `global` one; a right-sidebar tab keeps one per workspace (`workspace:<id>`),
 * so every Session that belongs to that workspace draws on the same sheet.
 * Snapshot files live in `boards/` beside this module.
 *
 * @module @local/dsh-tldraw
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'

export const name = 'dsh-tldraw'

/** Boards are served over HTTP; nothing else is needed to load. */
export const inject = ['webServer']

const here = dirname(fileURLToPath(import.meta.url))
const boardsDir = join(here, 'boards')
const MAX_BODY_BYTES = 32 * 1024 * 1024

/** The narrow `ctx` face this plugin uses. */
interface HostScope {
  effect(fn: () => () => void, label?: string): () => void
  inject(deps: string[], callback: (scope: CommandScope) => void): void
  webServer: {
    register(route: {
      kind: 'exact'
      path: string
      handler(req: IncomingMessage, res: ServerResponse): void | Promise<void>
    }): () => void
  }
}

/** The narrow `ctx.commands` face this plugin registers into. */
interface CommandScope {
  effect(fn: () => () => void, label?: string): () => void
  commands: {
    register(definition: {
      name: string
      description: string
      input?: { hint: string }
      handler(invocation: { rawInput: string }): { kind: 'success' | 'error'; text: string }
    }): () => void
  }
}

/**
 * Map a board scope onto its file.
 * @param scope - `global`, or `workspace:<workspaceId>`.
 * @returns the snapshot path, or undefined for an unusable scope.
 */
function boardFile(scope: string): string | undefined {
  if (scope === 'global') return join(boardsDir, 'global.json')
  if (!scope.startsWith('workspace:')) return undefined
  const id = scope.slice('workspace:'.length).replace(/[^A-Za-z0-9_-]/g, '_')
  return id === '' ? undefined : join(boardsDir, `workspace-${id}.json`)
}

/** Send one JSON response. */
function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'cache-control': 'no-store',
  })
  res.end(data)
}

/** Read a request body as JSON, refusing anything over the cap. */
function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8')
      if (raw.length > MAX_BODY_BYTES) {
        req.destroy()
        reject(new Error('request body too large'))
      }
    })
    req.on('end', () => {
      try {
        resolve(raw === '' ? null : JSON.parse(raw))
      } catch {
        reject(new Error('request body is not JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Message text from any thrown value. */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** One stored board row for the status listing. */
interface BoardRow {
  readonly scope: string
  readonly bytes: number
  readonly savedAt: string
}

/** Every snapshot file currently on disk. */
function listBoards(): BoardRow[] {
  let names: string[]
  try {
    names = readdirSync(boardsDir)
  } catch {
    return []
  }
  const rows: BoardRow[] = []
  for (const fileName of names) {
    if (!fileName.endsWith('.json')) continue
    const path = join(boardsDir, fileName)
    const scope = fileName === 'global.json' ? 'global' : `workspace:${fileName.slice('workspace-'.length, -'.json'.length)}`
    try {
      const info = statSync(path)
      rows.push({ scope, bytes: info.size, savedAt: new Date(info.mtimeMs).toISOString() })
    } catch {
      // A file removed between listing and stat is simply gone.
    }
  }
  return rows.sort((left, right) => left.scope.localeCompare(right.scope))
}

/** Read, replace, or clear one board. */
async function serveBoard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const scope = url.searchParams.get('scope') ?? ''
  const path = boardFile(scope)
  if (path === undefined) {
    sendJson(res, 400, { error: 'scope must be "global" or "workspace:<id>"' })
    return
  }
  if (req.method === 'GET') {
    try {
      // Read before writing the head: a missing board must answer 404, not a
      // committed 200 with no body.
      const data = readFileSync(path)
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(data)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT') sendJson(res, 404, { error: 'empty board' })
      else sendJson(res, 500, { error: message(error) })
    }
    return
  }
  if (req.method === 'PUT') {
    try {
      const body = await readJson(req)
      const snapshot = (body as { snapshot?: unknown } | null)?.snapshot
      if (snapshot === null || typeof snapshot !== 'object') throw new Error('body must be { "snapshot": {...} }')
      mkdirSync(boardsDir, { recursive: true })
      const temporary = `${path}.tmp`
      writeFileSync(temporary, JSON.stringify({ snapshot }), 'utf8')
      renameSync(temporary, path)
      sendJson(res, 200, { ok: true })
    } catch (error) {
      sendJson(res, 400, { error: message(error) })
    }
    return
  }
  if (req.method === 'DELETE') {
    rmSync(path, { force: true })
    sendJson(res, 200, { ok: true })
    return
  }
  sendJson(res, 405, { error: 'method not allowed' })
}

/** Format a byte count for the command reply. */
function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Render the board listing for `/tldraw status`. */
function statusText(): string {
  const rows = listBoards()
  if (rows.length === 0) return 'No canvas has been drawn yet. Open the Canvas panel or the workspace Canvas tab.'
  return rows.map((row) => `${row.scope} — ${size(row.bytes)}, saved ${row.savedAt}`).join('\n')
}

/** Handle one `/tldraw` invocation. */
function runCommand(rawInput: string): { kind: 'success' | 'error'; text: string } {
  const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
  const sub = parts[0] ?? ''
  if (sub === 'status') return { kind: 'success', text: statusText() }
  if (sub === 'clear') {
    const target = parts[1] ?? ''
    if (target === 'all') {
      rmSync(boardsDir, { recursive: true, force: true })
      return { kind: 'success', text: 'Cleared every canvas.' }
    }
    const path = boardFile(target)
    if (path === undefined) return { kind: 'error', text: 'Usage: /tldraw clear <global|all|workspace:<id>>' }
    rmSync(path, { force: true })
    return { kind: 'success', text: `Cleared the ${target} canvas.` }
  }
  return { kind: 'error', text: 'Subcommands: status, clear <global|all|workspace:<id>>' }
}

/** Register the board routes and the slash command. */
export function apply(ctx: HostScope): void {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-tldraw/board',
    handler: serveBoard,
  }), 'dsh-tldraw: board route')

  ctx.inject(['commands'], (scope) => {
    scope.effect(() => scope.commands.register({
      name: 'tldraw',
      description: 'Inspect or clear the tldraw canvases',
      input: { hint: '<status|clear>' },
      handler: ({ rawInput }) => runCommand(rawInput),
    }), 'dsh-tldraw: /tldraw command')
  })
}
