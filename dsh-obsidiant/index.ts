/**
 * dsh-obsidiant Host half: reports the Obsidian app and its vaults, and opens a
 * vault on the desktop. The browser half renders and calls these two routes.
 */
import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = '@local/dsh-obsidiant'
export const inject = ['webServer']

const APP_PATH = '/Applications/Obsidian.app'
const VAULT_INDEX = join(homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json')

interface PluginConfig {
  /** Vault name opened when the request names none. Empty means the first known vault. */
  vault: string
  /** Web vault URL; empty opens the desktop app instead of embedding. */
  url: string
}

interface Vault {
  name: string
  path: string
}

interface Status {
  app: boolean
  vaults: Vault[]
  vault?: string
  url: string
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

/** Vaults as Obsidian itself lists them, newest first. A missing or broken index is not an error. */
function readVaults(): Vault[] {
  const raw = (() => {
    try {
      return readFileSync(VAULT_INDEX, 'utf8')
    } catch {
      return ''
    }
  })()
  if (raw === '') return []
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

function resolveVault(vaults: Vault[], configured: string): string | undefined {
  if (configured !== '') return vaults.some((vault) => vault.name === configured) ? configured : undefined
  return vaults[0]?.name
}

/** Open the app, or the vault through its URL scheme. macOS only; other platforms say so. */
function launchObsidian(vault: string | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') {
      reject(new Error('Opening Obsidian is supported on macOS only.'))
      return
    }
    const target = vault === undefined ? ['-a', 'Obsidian'] : [`obsidian://open?vault=${encodeURIComponent(vault)}`]
    execFile('/usr/bin/open', target, { timeout: 10_000 }, (error) => {
      if (error === null) resolve()
      else reject(error)
    })
  })
}

export function apply(ctx: HostContext): void {
  const here = dirname(fileURLToPath(import.meta.url))
  const configPath = join(here, 'config.json')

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

  const status = (): Status => {
    const vaults = readVaults()
    const config = readConfig()
    // Only http(s) may reach the iframe: a javascript: URL in config.json would
    // otherwise run in the page that hosts the plugin.
    const url = /^https?:\/\//u.test(config.url) ? config.url : ''
    return {
      app: existsSync(APP_PATH),
      vaults,
      vault: resolveVault(vaults, config.vault),
      url,
    }
  }

  const open = async (requested: string): Promise<void> => {
    const vaults = readVaults()
    const vault = requested !== '' ? requested : resolveVault(vaults, readConfig().vault)
    if (vault !== undefined && !vaults.some((entry) => entry.name === vault)) {
      throw new Error(`Unknown vault: ${vault}`)
    }
    await launchObsidian(vault)
  }

  const runCommand = async (rawInput: string) => {
    const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
    const sub = parts[0] ?? 'status'
    if (sub === 'status') {
      const state = status()
      const vaults = state.vaults.map((vault) => vault.name).join(', ') || 'none'
      return {
        kind: 'success' as const,
        text: `Obsidian ${state.app ? 'installed' : 'not installed'}; vaults: ${vaults}; active: ${state.vault ?? 'none'}; ${state.url === '' ? 'desktop app' : `embedding ${state.url}`}.`,
      }
    }
    if (sub === 'open') {
      await open(parts.slice(1).join(' '))
      return { kind: 'success' as const, text: 'Opened Obsidian on your desktop.' }
    }
    return { kind: 'error' as const, text: 'Subcommands: status, open [vault]' }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-obsidiant/status',
    handler: (_req, res) => {
      sendJson(res, 200, status())
    },
  }), 'dsh-obsidiant: status route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-obsidiant/open',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        await open(typeof body.vault === 'string' ? body.vault : '')
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-obsidiant: open route')

  // Optional: a headless composition has no command registry, and the plugin still works.
  ctx.inject(['commands'], (scope) => {
    scope.effect(() => scope.commands.register({
      name: 'obsidiant',
      description: 'Open Obsidian, or report the app and its vaults',
      input: { hint: '<status|open [vault]>' },
      handler: ({ rawInput }) => runCommand(rawInput),
    }), 'dsh-obsidiant: /obsidiant command')
  })
}
