/**
 * dsh-enhance Host half: owns ttyd processes and exposes them to the browser
 * through one same-origin route. The browser half only renders iframes.
 */
import { spawn, execFile, execFileSync } from 'node:child_process'
import { createServer, connect } from 'node:net'
import { createServer as createHttpServer, request } from 'node:http'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { decodeLogo, LOGO_MIME, logoFileName } from './logo'
import { normalizePins, orderPinnedModels } from './model-pins'

export const name = '@local/dsh-enhance'
export const inject = ['webServer']

const DEFAULT_THEME = {
  background: '#17191d',
  foreground: '#d7dce5',
  cursor: '#d7dce5',
  selectionBackground: '#2b3240',
  black: '#17191d',
  red: '#f07178',
  green: '#7ee787',
  yellow: '#ffd479',
  blue: '#79b8ff',
  magenta: '#d2a8ff',
  cyan: '#76e3ea',
  white: '#d7dce5',
  brightBlack: '#6b7280',
  brightRed: '#ff8b92',
  brightGreen: '#9ef0a5',
  brightYellow: '#ffe3a3',
  brightBlue: '#a5d6ff',
  brightMagenta: '#e2c5ff',
  brightCyan: '#a5f3f8',
  brightWhite: '#ffffff',
}

const SHELL_CANDIDATES = [
  process.env.SHELL,
  '/bin/zsh',
  '/bin/bash',
  '/opt/homebrew/bin/fish',
  '/usr/local/bin/fish',
  '/opt/homebrew/bin/pwsh',
  '/usr/local/bin/pwsh',
  '/bin/sh',
]

const EDITOR_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'

function findTtyd(config: any): string | undefined {
  if (typeof config.ttyd === 'string' && existsSync(config.ttyd)) return config.ttyd
  try {
    return execFileSync('which', ['ttyd'], { encoding: 'utf8' }).trim() || undefined
  } catch {
    return undefined
  }
}

function discoverShells(): Array<{ path: string; name: string }> {
  const seen = new Set()
  const shells = []
  for (const path of SHELL_CANDIDATES) {
    if (typeof path !== 'string' || path === '' || seen.has(path) || !existsSync(path)) continue
    seen.add(path)
    shells.push({ path, name: path.split('/').pop() })
  }
  return shells
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

function readJson(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > 8_000_000) req.destroy()
    })
    req.on('end', () => {
      try {
        resolve(body === '' ? {} : JSON.parse(body))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: any, status: number, body: any) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(data),
  })
  res.end(data)
}

const GIT_MAX_FILE = 512 * 1024
const GIT_BIN = ['/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git']
  .find((candidate) => existsSync(candidate)) ?? 'git'

/** Run git without a shell, bounded in time and output. */
export function apply(ctx: any, config: any = {}) {
  const here = dirname(fileURLToPath(import.meta.url))
  const rootDir = existsSync(join(here, 'config.json')) ? here : join(here, '..')
  const configPath = join(rootDir, 'config.json')
  const flowDbPath = join(rootDir, 'flow.db')
  let flowDb: DatabaseSync | undefined
  const openFlowDb = (): DatabaseSync => {
    if (flowDb !== undefined) return flowDb
    flowDb = new DatabaseSync(flowDbPath)
    flowDb.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS flow_events (
        session_id TEXT NOT NULL,
        turn INTEGER NOT NULL,
        step INTEGER NOT NULL,
        id TEXT NOT NULL,
        phase TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        status TEXT NOT NULL,
        meta TEXT,
        time INTEGER,
        seq INTEGER,
        tool TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (session_id, turn, id)
      );
      CREATE INDEX IF NOT EXISTS flow_events_turn ON flow_events(session_id, turn);
    `)
    // Older databases predate the tool column; add it in place.
    const columns = flowDb.prepare('PRAGMA table_info(flow_events)').all() as Array<{ name?: string }>
    if (!columns.some((column) => column.name === 'tool')) {
      flowDb.exec('ALTER TABLE flow_events ADD COLUMN tool TEXT')
    }
    return flowDb
  }
  const readRaw = () => {
    try {
      return JSON.parse(readFileSync(configPath, 'utf8'))
    } catch {
      return {}
    }
  }
  const readConfig = () => {
    const raw = readRaw()
    return {
      ...raw,
      customLeftbar: raw.customLeftbar !== false,
      globalBar: raw.globalBar !== false,
      statusbar: raw.statusbar !== false,
      statusbarSegments: raw.statusbarSegments !== null && typeof raw.statusbarSegments === 'object'
        ? raw.statusbarSegments
        : { left: ['session'], center: ['cwd'], right: ['status', 'running', 'jobs', 'time'] },
      virtualGroups: raw.virtualGroups !== false,
      splitPanes: raw.splitPanes !== false,
      rightbar: raw.rightbar !== false,
      flow: raw.flow !== false,
      pinnedModels: normalizePins(raw.pinnedModels),
    }
  }
  const refreshModelCatalog = (): void => {
    const service = ctx.get('llm')
    if (service === undefined) return
    try {
      for (const provider of service.listProviders()) ctx.emit('llm/models-updated', provider.id)
    } catch {
      // No listeners in a headless composition.
    }
  }
  // shortcut: wraps the core LLM registry's listModels until DSH exposes a
  // model-order hook; restore it on unload so a reload can wrap again.
  ctx.inject(['llm'], (scope: any) => {
    const proto = Object.getPrototypeOf(scope.llm)
    const shared = ((globalThis as any)[Symbol.for('@local/dsh-enhance/llm-list-models')] ??= { original: null })
    if (shared.original === null && proto !== null && typeof proto.listModels === 'function') {
      shared.original = proto.listModels
      proto.listModels = async function (this: any, provider: string) {
        const models = await shared.original.call(this, provider)
        return orderPinnedModels(models, provider, readConfig().pinnedModels)
      }
    }
    scope.effect(() => () => {
      if (shared.original !== null && proto.listModels !== shared.original) {
        proto.listModels = shared.original
        shared.original = null
      }
    }, 'dsh-enhance: model pins hook')
  })
  const ttydPath = findTtyd(config)
  const shells = discoverShells()
  const maxTerminals = Number.isFinite(config.maxTerminals) ? config.maxTerminals : 6
  const terminals = new Map<string, any>()
  const badgesPath = join(rootDir, 'badges.json')
  const logoDir = join(rootDir, 'logos')
  const decoratorsPath = join(rootDir, 'decorators.json')
  const groupsPath = join(rootDir, 'groups.json')
  let sequence = 0

  const close = (id: string) => {
    const terminal = terminals.get(id)
    if (terminal === undefined) return false
    terminals.delete(id)
    try {
      terminal.proc.kill('SIGTERM')
    } catch {
      // already gone
    }
    const timer = setTimeout(() => {
      try {
        terminal.proc.kill('SIGKILL')
      } catch {
        // already gone
      }
    }, 1500)
    timer.unref?.()
    return true
  }

  const create = async (body: any) => {
    if (ttydPath === undefined) throw new Error('ttyd not found')
    if (terminals.size >= maxTerminals) throw new Error('terminal limit reached')
    const requested = typeof body.shell === 'string' ? body.shell : undefined
    const shell = shells.find((entry) => entry.path === requested)?.path ?? shells[0]?.path
    if (shell === undefined) throw new Error('no shell found')
    const cwd = typeof body.cwd === 'string' && existsSync(body.cwd) ? body.cwd : (process.env.HOME ?? process.cwd())
    const theme = body.theme !== null && typeof body.theme === 'object' ? body.theme : DEFAULT_THEME
    const port = await freePort()
    const args = [
      '-p', String(port),
      '-i', '127.0.0.1',
      '-W',
      '-w', cwd,
      '-t', `theme=${JSON.stringify(theme)}`,
      '-t', `fontSize=${Number.isFinite(config.fontSize) ? config.fontSize : 13}`,
      '-t', `fontFamily=${typeof config.fontFamily === 'string' && config.fontFamily !== ''
        ? config.fontFamily
        : "'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', monospace"}`,
      shell,
    ]
    const proc = spawn(ttydPath, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    const id = `t${++sequence}`
    const entry = {
      id,
      port,
      shell,
      cwd,
      title: typeof body.title === 'string' && body.title !== '' ? body.title : shell.split('/').pop(),
      proc,
      createdAt: Date.now(),
    }
    terminals.set(id, entry)
    proc.on('exit', () => {
      terminals.delete(id)
    })
    proc.stderr.on('data', () => {})
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (proc.exitCode !== null) {
      terminals.delete(id)
      throw new Error('ttyd exited before listening')
    }
    return {
      id,
      port,
      shell,
      cwd,
      title: entry.title,
      url: `http://127.0.0.1:${port}/`,
    }
  }

  const list = () => [...terminals.values()].map((terminal) => ({
    id: terminal.id,
    port: terminal.port,
    shell: terminal.shell,
    cwd: terminal.cwd,
    title: terminal.title,
    url: `http://127.0.0.1:${terminal.port}/`,
  }))

  const commandHelp = 'Subcommands: status, terminal [shell], stop <terminal> <id>, config'

  const runCommand = async (rawInput: string): Promise<{ kind: 'success' | 'error'; text: string }> => {
    const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
    const sub = parts[0] ?? ''
    if (sub === '' || sub === 'help') return { kind: 'success', text: commandHelp }
    if (sub === 'status') {
      return {
        kind: 'success',
        text: [`ttyd: ${ttydPath ?? 'not found'}`, `terminals: ${terminals.size}/${maxTerminals}`].join('\n'),
      }
    }
    if (sub === 'terminal') {
      const terminal = await create({ shell: parts[1] })
      return { kind: 'success', text: `Terminal ${terminal.id} ready: ${terminal.url}` }
    }
    if (sub === 'stop') {
      const id = parts[1]
      if (id === undefined) return { kind: 'error', text: 'Usage: /enhance stop <terminal> <id>' }
      return close(id) ? { kind: 'success', text: `Stopped terminal ${id}.` } : { kind: 'error', text: `No terminal ${id}.` }
    }
    if (sub === 'config') return { kind: 'success', text: JSON.stringify(readConfig(), null, 2) }
    return { kind: 'error', text: `Unknown subcommand "${sub}". ${commandHelp}` }
  }

  // Optional: a headless composition has no command registry, and the plugin still works.
  ctx.inject(['commands'], (scope: any) => {
    scope.effect(() => scope.commands.register({
      name: 'enhance',
      description: 'Open a terminal or report dsh-enhance status',
      input: { hint: '<status|terminal|stop|config>' },
      handler: ({ rawInput }) => runCommand(rawInput),
    }), 'dsh-enhance: /enhance command')
  })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/terminals',
    handler: async (req, res) => {
      try {
        if (req.method === 'GET') {
          sendJson(res, 200, { terminals: list(), shells, ttyd: ttydPath !== undefined })
          return
        }
        if (req.method === 'POST') {
          const body = await readJson(req)
          if (body.op === 'close') {
            sendJson(res, 200, { ok: close(body.id) })
            return
          }
          const terminal = await create(body)
          sendJson(res, 200, { ok: true, terminal })
          return
        }
        sendJson(res, 405, { error: 'method not allowed' })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-enhance: terminal route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/badges',
    handler: async (req, res) => {
      if (req.method === 'GET') {
        try {
          sendJson(res, 200, JSON.parse(readFileSync(badgesPath, 'utf8')))
        } catch {
          sendJson(res, 200, { shadowBrowser: false, workspaces: {} })
        }
        return
      }
      if (req.method === 'POST') {
        try {
          const body = await readJson(req)
          writeFileSync(badgesPath, JSON.stringify(body, null, 2) + '\n')
          sendJson(res, 200, { ok: true })
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      sendJson(res, 405, { error: 'method not allowed' })
    },
  }), 'dsh-enhance: badges route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/logo',
    handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (req.method === 'GET') {
        const file = url.searchParams.get('file') ?? ''
        if (!/^[a-f0-9]{16}\.(png|jpg|webp|gif|svg)$/.test(file)) {
          res.writeHead(400)
          res.end()
          return
        }
        try {
          const bytes = readFileSync(join(logoDir, file))
          const ext = file.slice(file.lastIndexOf('.') + 1)
          const headers: Record<string, string | number> = {
            'content-type': LOGO_MIME[ext],
            'content-length': bytes.length,
            'cache-control': 'public, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
          }
          // The URL is same-origin: sandbox an SVG so opening it directly cannot run script.
          if (ext === 'svg') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'"
          res.writeHead(200, headers)
          res.end(bytes)
        } catch {
          res.writeHead(404)
          res.end()
        }
        return
      }
      if (req.method === 'POST') {
        try {
          const body = await readJson(req)
          if (typeof body.path !== 'string' || body.path === '') throw new Error('workspace path required')
          const logo = decodeLogo(body.data)
          mkdirSync(logoDir, { recursive: true })
          const stem = logoFileName(body.path)
          for (const ext of Object.keys(LOGO_MIME)) {
            try {
              unlinkSync(join(logoDir, stem + '.' + ext))
            } catch {
              // no previous logo in this format
            }
          }
          writeFileSync(join(logoDir, stem + '.' + logo.ext), logo.bytes)
          sendJson(res, 200, {
            ok: true,
            url: '/dsh-enhance/logo?file=' + stem + '.' + logo.ext + '&v=' + Date.now(),
          })
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      sendJson(res, 405, { error: 'method not allowed' })
    },
  }), 'dsh-enhance: logo route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/decorators',
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        sendJson(res, 200, JSON.parse(readFileSync(decoratorsPath, 'utf8')))
      } catch {
        sendJson(res, 200, { tools: {}, variants: {} })
      }
    },
  }), 'dsh-enhance: decorators route')

  const jsonFileRoute = (path: string, filePath: string, fallback: any) => ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path,
    handler: async (req, res) => {
      if (req.method === 'GET') {
        try {
          sendJson(res, 200, JSON.parse(readFileSync(filePath, 'utf8')))
        } catch {
          sendJson(res, 200, fallback)
        }
        return
      }
      if (req.method === 'POST') {
        try {
          const body = await readJson(req)
          writeFileSync(filePath, JSON.stringify(body, null, 2) + '\n')
          sendJson(res, 200, { ok: true })
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      sendJson(res, 405, { error: 'method not allowed' })
    },
  }), 'dsh-enhance: ' + path)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/config',
    handler: async (req, res) => {
      if (req.method === 'GET') {
        sendJson(res, 200, readConfig())
        return
      }
      if (req.method === 'POST') {
        try {
          const body = await readJson(req)
          writeFileSync(configPath, JSON.stringify(body, null, 2) + '\n')
          refreshModelCatalog()
          sendJson(res, 200, { ok: true })
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      sendJson(res, 405, { error: 'method not allowed' })
    },
  }), 'dsh-enhance: config route')
  jsonFileRoute('/dsh-enhance/groups', groupsPath, { groups: [] })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/model-pins',
    handler: async (req, res) => {
      try {
        if (req.method === 'GET') {
          const providers: Array<{ id: string; name: string; models: Array<{ id: string; name: string }> }> = []
          const service = ctx.get('llm')
          if (service !== undefined) {
            for (const provider of service.listProviders()) {
              try {
                const models = await service.listModels(provider.id)
                providers.push({
                  id: provider.id,
                  name: provider.name,
                  models: models.map((model: any) => ({ id: model.id, name: model.name })),
                })
              } catch {
                // A failing provider lists nothing; the others still show.
              }
            }
          }
          sendJson(res, 200, { pins: readConfig().pinnedModels, providers })
          return
        }
        if (req.method === 'POST') {
          const body = await readJson(req)
          const pins = normalizePins(body.pins)
          writeFileSync(configPath, JSON.stringify({ ...readRaw(), pinnedModels: pins }, null, 2) + '\n')
          refreshModelCatalog()
          sendJson(res, 200, { ok: true, pins })
          return
        }
        sendJson(res, 405, { error: 'method not allowed' })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-enhance: model pins route')


  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/flow',
    handler: async (req, res) => {
      try {
        const db = openFlowDb()
        if (req.method === 'GET') {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const sessionId = url.searchParams.get('sessionId') ?? ''
          const turnParam = url.searchParams.get('turn')
          if (turnParam === null) {
            const rows = db.prepare('SELECT DISTINCT turn FROM flow_events WHERE session_id = ? ORDER BY turn ASC').all(sessionId)
            sendJson(res, 200, { turns: rows.map((row: any) => row.turn) })
            return
          }
          const turn = Number(turnParam)
          if (!Number.isFinite(turn)) {
            sendJson(res, 400, { error: 'turn required' })
            return
          }
          const rows = db.prepare('SELECT id, turn, step, phase, title, detail, status, meta, time, seq, tool FROM flow_events WHERE session_id = ? AND turn = ? ORDER BY step ASC, seq ASC, id ASC').all(sessionId, turn)
          sendJson(res, 200, { events: rows })
          return
        }
        if (req.method === 'POST') {
          const body = await readJson(req)
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
          const turn = Number(body.turn)
          const events = Array.isArray(body.events) ? body.events : []
          if (sessionId === '' || !Number.isFinite(turn)) {
            sendJson(res, 400, { error: 'sessionId and turn required' })
            return
          }
          const statement = db.prepare(`
            INSERT INTO flow_events (session_id, turn, step, id, phase, title, detail, status, meta, time, seq, tool, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(session_id, turn, id) DO UPDATE SET
              step = excluded.step,
              phase = excluded.phase,
              title = excluded.title,
              detail = excluded.detail,
              status = excluded.status,
              meta = excluded.meta,
              time = excluded.time,
              seq = excluded.seq,
              tool = excluded.tool,
              updated_at = excluded.updated_at
          `)
          const now = Date.now()
          db.exec('BEGIN')
          try {
            for (const event of events) {
              if (event === null || typeof event !== 'object') continue
              if (typeof event.id !== 'string' || event.id === '') continue
              statement.run(
                sessionId,
                turn,
                Number.isFinite(event.step) ? event.step : 1,
                event.id,
                typeof event.phase === 'string' ? event.phase : 'other',
                typeof event.title === 'string' ? event.title : '',
                typeof event.detail === 'string' ? event.detail : '',
                typeof event.status === 'string' ? event.status : 'idle',
                typeof event.meta === 'string' ? event.meta : null,
                Number.isFinite(event.time) ? event.time : null,
                Number.isFinite(event.seq) ? event.seq : null,
                typeof event.tool === 'string' ? event.tool : null,
                now,
              )
            }
            db.exec('COMMIT')
          } catch (error) {
            db.exec('ROLLBACK')
            throw error
          }
          sendJson(res, 200, { ok: true, count: events.length })
          return
        }
        sendJson(res, 405, { error: 'method not allowed' })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-enhance: flow route')


  ctx.effect(() => () => {
    for (const id of [...terminals.keys()]) close(id)
  }, 'dsh-enhance: terminal cleanup')
}
