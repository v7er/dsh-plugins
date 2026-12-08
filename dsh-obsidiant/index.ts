/**
 * dsh-obsidiant Host half: runs Obsidian in a Linux container rendered by
 * Xvfb and streamed by noVNC, and exposes it on loopback. The desktop app is
 * never launched; the browser half only iframes port 6080.
 */
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = '@local/dsh-obsidiant'
export const inject = ['webServer']

const CONTAINER = 'dsh-obsidiant'
const IMAGE = 'dsh-obsidian:1.15.1'
const PORT = 6080
const NOVNC = `http://127.0.0.1:${PORT}/vnc.html?autoconnect=1&resize=scale&reconnect=1&reconnect_delay=1000`
const DOCKER_CANDIDATES = ['/usr/local/bin/docker', '/opt/homebrew/bin/docker', '/usr/bin/docker']
const VAULT_INDEX = join(homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json')

interface PluginConfig {
  /** Vault name to open; empty means the most recently opened vault. */
  vault: string
  /** Web vault URL that replaces the container; empty means noVNC. */
  url: string
}

interface Vault {
  name: string
  path: string
}

interface Status {
  docker: boolean
  image: boolean
  running: boolean
  mode: 'vnc' | 'web'
  url: string
  vault: Vault | null
  error?: string
}

interface HttpRequest {
  method?: string
  on(event: 'data', listener: (chunk: Buffer) => void): void
  on(event: 'end', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
  destroy(): void
}

interface HttpResponse {
  writeHead(status: number, headers: Record<string, string>): void
  end(body?: string): void
}

interface CommandScope {
  effect(fn: () => () => void, label?: string): () => void
  commands: {
    register(definition: {
      name: string
      description: string
      input?: { hint: string }
      handler(invocation: { rawInput: string }): Promise<{ kind: 'success' | 'error'; text: string }>
    }): () => void
  }
}

interface HostContext {
  effect(fn: () => () => void, label?: string): () => void
  webServer: {
    register(route: {
      kind: 'exact'
      path: string
      handler(req: HttpRequest, res: HttpResponse): void | Promise<void>
    }): () => void
  }
  inject(deps: string[], fn: (scope: CommandScope) => void): void
}

function sendJson(res: HttpResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(Buffer.byteLength(data)),
  })
  res.end(data)
}

function readJson(req: HttpRequest): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk.toString()
      if (body.length > 64_000) req.destroy()
    })
    req.on('end', () => {
      try {
        const parsed: unknown = body === '' ? {} : JSON.parse(body)
        resolve(parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : {})
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
    req.on('error', reject)
  })
}

function findDocker(): string | undefined {
  const known = DOCKER_CANDIDATES.find((candidate) => existsSync(candidate))
  if (known !== undefined) return known
  try {
    const found = execFileSync('/usr/bin/which', ['docker'], { encoding: 'utf8' }).trim()
    return found === '' ? undefined : found
  } catch {
    return undefined
  }
}

function run(command: string, args: string[], timeout = 30_000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout, encoding: 'utf8' }, (error, stdout, stderr) => {
      resolve({ ok: error === null, out: stdout ?? '', err: stderr ?? '' })
    })
  })
}

/** Vaults as Obsidian itself lists them, newest first. A missing or broken index is not an error. */
function readVaults(): Vault[] {
  let raw = ''
  try {
    raw = readFileSync(VAULT_INDEX, 'utf8')
  } catch {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  const vaults = parsed !== null && typeof parsed === 'object' ? (parsed as { vaults?: unknown }).vaults : undefined
  if (vaults === null || typeof vaults !== 'object') return []
  const rows: Array<Vault & { ts: number }> = []
  for (const entry of Object.values(vaults as Record<string, unknown>)) {
    if (entry === null || typeof entry !== 'object') continue
    const path = (entry as { path?: unknown }).path
    if (typeof path !== 'string' || path === '') continue
    const ts = (entry as { ts?: unknown }).ts
    rows.push({ name: basename(path), path, ts: typeof ts === 'number' ? ts : 0 })
  }
  rows.sort((a, b) => b.ts - a.ts)
  return rows.map(({ name, path }) => ({ name, path }))
}

function resolveVault(vaults: Vault[], configured: string): Vault | null {
  if (configured !== '') return vaults.find((vault) => vault.name === configured) ?? null
  return vaults[0] ?? null
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    const done = (open: boolean) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(500, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

export function apply(ctx: HostContext): void {
  const here = dirname(fileURLToPath(import.meta.url))
  const configPath = join(here, 'config.json')
  const dataDir = join(here, '.data')
  const dockerPath = findDocker()
  let dockerCheckedAt = 0
  let dockerReady = false

  const readConfig = (): PluginConfig => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(configPath, 'utf8'))
      const record = parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
      return {
        vault: typeof record.vault === 'string' ? record.vault : '',
        url: typeof record.url === 'string' ? record.url : '',
      }
    } catch {
      return { vault: '', url: '' }
    }
  }

  const docker = (args: string[], timeout?: number) => {
    if (dockerPath === undefined) return Promise.resolve({ ok: false, out: '', err: 'docker not found' })
    return run(dockerPath, args, timeout)
  }

  const dockerAvailable = async (): Promise<boolean> => {
    if (dockerPath === undefined) return false
    if (Date.now() - dockerCheckedAt < 5_000) return dockerReady
    const result = await docker(['version', '--format', '{{.Server.Version}}'], 5_000)
    dockerReady = result.ok
    dockerCheckedAt = Date.now()
    return dockerReady
  }

  const containerRunning = async (): Promise<boolean> => {
    const result = await docker(['inspect', '-f', '{{.State.Running}}', CONTAINER], 5_000)
    return result.ok && result.out.trim() === 'true'
  }

  const status = async (): Promise<Status> => {
    const config = readConfig()
    const vault = resolveVault(readVaults(), config.vault)
    const webUrl = /^https?:\/\//u.test(config.url) ? config.url : ''
    const available = await dockerAvailable()
    const running = available ? await containerRunning() : false
    return {
      docker: available,
      image: available ? (await docker(['image', 'inspect', IMAGE], 5_000)).ok : false,
      running,
      mode: webUrl === '' ? 'vnc' : 'web',
      url: webUrl !== '' ? webUrl : running ? NOVNC : '',
      vault,
    }
  }

  // One start at a time: the sidebar pane and the rightbar tab may both ask.
  let starting: Promise<string> | null = null

  const doStart = async (): Promise<string> => {
    const config = readConfig()
    if (/^https?:\/\//u.test(config.url)) return config.url
    if (!(await dockerAvailable())) throw new Error('Docker is not running. Start OrbStack or Docker Desktop.')
    if (!(await docker(['image', 'inspect', IMAGE], 5_000)).ok) {
      throw new Error(`Image ${IMAGE} is missing. Build it: docker build -t ${IMAGE} ${join(here, 'docker')}`)
    }
    const vault = resolveVault(readVaults(), config.vault)
    if (vault === null) throw new Error('No Obsidian vault found. Open Obsidian once on this Mac to register one.')
    if (vault.name.includes(':')) throw new Error(`Vault name "${vault.name}" contains ":", which Docker volume syntax cannot mount.`)
    if (await containerRunning()) return NOVNC
    if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true })

    // The vault keeps its own folder name inside the container so Obsidian
    // shows the real vault name rather than the mount point.
    const mountedVault = `/vault/${vault.name}`

    // Recreate every time: the vault and the host user are fixed at run time.
    await docker(['rm', '-f', CONTAINER], 15_000)
    const uid = process.getuid?.()
    const gid = process.getgid?.()
    const args = [
      'run', '-d', '--name', CONTAINER,
      ...(uid !== undefined && gid !== undefined ? ['--user', `${uid}:${gid}`] : []),
      '--platform', 'linux/arm64',
      '--shm-size', '512m',
      '-p', `127.0.0.1:${PORT}:${PORT}`,
      '-e', 'HOME=/data',
      '-e', `OBSIDIAN_VAULT=${mountedVault}`,
      '-v', `${dataDir}:/data`,
      '-v', `${vault.path}:${mountedVault}`,
      '-l', 'dsh-obsidiant=1',
      IMAGE,
    ]
    const result = await docker(args, 60_000)
    if (!result.ok) throw new Error(result.err.trim() || 'docker run failed')

    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      // A TCP connect is not enough: noVNC's static page must answer too.
      if (await portOpen(PORT)) {
        try {
          const page = await fetch(`http://127.0.0.1:${PORT}/vnc.html`)
          if (page.ok) return NOVNC
        } catch {
          // websockify is still coming up
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    throw new Error('noVNC did not start; run docker logs dsh-obsidiant')
  }

  const start = (): Promise<string> => {
    if (starting === null) {
      starting = doStart().finally(() => { starting = null })
    }
    return starting
  }

  const stop = async (): Promise<void> => {
    await docker(['stop', CONTAINER], 20_000)
  }

  const runCommand = async (rawInput: string) => {
    const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
    const sub = parts[0] ?? 'status'
    if (sub === 'status') {
      const state = await status()
      return {
        kind: 'success' as const,
        text: `docker: ${state.docker ? 'up' : 'down'}; image: ${state.image ? 'present' : 'missing'}; running: ${state.running ? 'yes' : 'no'}; vault: ${state.vault?.name ?? 'none'}.`,
      }
    }
    if (sub === 'start') {
      const url = await start()
      return { kind: 'success' as const, text: `Obsidian is streaming at ${url}` }
    }
    if (sub === 'stop') {
      await stop()
      return { kind: 'success' as const, text: 'Stopped the Obsidian container.' }
    }
    return { kind: 'error' as const, text: 'Subcommands: status, start, stop' }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-obsidiant/status',
    handler: async (_req, res) => {
      try {
        sendJson(res, 200, await status())
      } catch (error) {
        sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-obsidiant: status route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-obsidiant/start',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        await readJson(req)
        sendJson(res, 200, { ok: true, url: await start() })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-obsidiant: start route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-obsidiant/stop',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        await stop()
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-obsidiant: stop route')

  // Optional: a headless composition has no command registry, and the plugin still works.
  ctx.inject(['commands'], (scope) => {
    scope.effect(() => scope.commands.register({
      name: 'obsidiant',
      description: 'Start, stop, or report the containerized Obsidian view',
      input: { hint: '<status|start|stop>' },
      handler: ({ rawInput }) => runCommand(rawInput),
    }), 'dsh-obsidiant: /obsidiant command')
  })
}
