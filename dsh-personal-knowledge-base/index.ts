/**
 * Personal knowledge base Host half.
 *
 * The vault is a plain folder of Markdown files. This module owns every read and
 * write, keeps paths inside the vault, writes atomically, and refuses to
 * overwrite a file another process changed after the client loaded it.
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'

export const name = 'dsh-personal-knowledge-base'
export const inject = ['webServer']

const here = dirname(fileURLToPath(import.meta.url))
const configPath = join(here, 'config.json')
const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_SEARCH_FILES = 4000
const MAX_TREE_ENTRIES = 5000
const MAX_SEARCH_CACHE_BYTES = 32 * 1024 * 1024
const searchCache = new Map<string, { mtime: number; text: string }>()
let searchCacheBytes = 0
const NOTE_EXTENSIONS = new Set(['.md', '.markdown'])
const IMAGE_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
])
const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash', '.dsh-kb-trash', '.DS_Store'])

interface Settings {
  vault: string
  dailyDir: string
  dailyTemplate: string
}

const DEFAULT_TEMPLATE = '# {date}\n\n## Notes\n\n'

const DEFAULTS: Settings = {
  vault: '',
  dailyDir: 'Daily',
  dailyTemplate: DEFAULT_TEMPLATE,
}

interface WebServerRoute {
  kind: 'exact'
  path: string
  handler(request: IncomingMessage, response: ServerResponse): void | Promise<void>
}

interface CommandScope {
  effect(fn: () => () => void, label?: string): void
  commands: {
    register(definition: {
      name: string
      description: string
      input?: { hint: string }
      handler(invocation: { rawInput: string }): Promise<{ kind: 'success' | 'error'; text: string }>
    }): () => void
  }
}

interface PluginScope {
  webServer: {
    register(route: WebServerRoute): () => void
  }
  inject(services: string[], callback: (scope: CommandScope) => void): void
  effect(fn: () => () => void, label?: string): void
}

interface TreeFile {
  type: 'file'
  name: string
  path: string
  mtime: number
  size: number
}

interface TreeDir {
  type: 'dir'
  name: string
  path: string
  children: Array<TreeDir | TreeFile>
}

type TreeNode = TreeDir | TreeFile

interface SearchHit {
  path: string
  title: string
  excerpt: string
  matches: number
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function normalizeSettings(input: unknown): Settings {
  const value = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {}
  const vault = typeof value.vault === 'string' ? value.vault : DEFAULTS.vault
  const requestedDir = typeof value.dailyDir === 'string' && value.dailyDir.trim() !== ''
    ? value.dailyDir.trim()
    : DEFAULTS.dailyDir
  const dailyDir = cleanRelative(requestedDir)
    .split('/')
    .filter(part => part !== '..' && !part.startsWith('.'))
    .join('/') || DEFAULTS.dailyDir
  const template = typeof value.dailyTemplate === 'string' && value.dailyTemplate !== ''
    ? value.dailyTemplate
    : DEFAULTS.dailyTemplate
  const dailyTemplate = template.slice(0, 100_000)
  return { vault, dailyDir, dailyTemplate }
}

function loadSettings(): { settings: Settings; error: string } {
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, 'utf8'))
    return { settings: normalizeSettings(parsed), error: '' }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return { settings: { ...DEFAULTS }, error: '' }
    return { settings: { ...DEFAULTS }, error: `Settings were ignored: ${message(error)}` }
  }
}

function saveSettings(settings: Settings): void {
  const temporary = `${configPath}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, configPath)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

function cleanRelative(value: string): string {
  return value
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter(part => part !== '' && part !== '.')
    .join('/')
}

export function assertRelative(value: string): string {
  if (typeof value !== 'string' || value.includes('\0')) throw new Error('Invalid path')
  const parts = cleanRelative(value).split('/').filter(Boolean)
  if (parts.length === 0) throw new Error('Path is required')
  if (/^[a-zA-Z]:$/.test(parts[0])) throw new Error('Path escapes the vault')
  for (const part of parts) {
    if (part === '..') throw new Error('Path escapes the vault')
    if (part.startsWith('.')) throw new Error('Hidden paths are not available')
  }
  return parts.join('/')
}

function isNote(path: string): boolean {
  return NOTE_EXTENSIONS.has(extname(path).toLowerCase())
}

function vaultRoot(settings: Settings): string {
  if (settings.vault === '') throw new Error('Choose a vault folder first')
  try {
    const root = realpathSync(settings.vault)
    if (!statSync(root).isDirectory()) throw new Error('The vault path is not a folder')
    return root
  } catch (error) {
    throw new Error(`The vault is unavailable: ${message(error)}`)
  }
}

/** Resolve a vault-relative path, following no symlink that leaves the vault. */
function insideVault(root: string, value: string, mode: 'read' | 'write' | 'create'): { path: string; relative: string } {
  const rel = assertRelative(value)
  const realRoot = realpathSync(root)
  const target = resolve(realRoot, rel)
  if (!target.startsWith(`${realRoot}${sep}`) && target !== realRoot) throw new Error('Path escapes the vault')

  let cursor = mode === 'create' ? dirname(target) : target
  while (!existsSync(cursor) && cursor !== dirname(cursor)) cursor = dirname(cursor)
  const realCursor = realpathSync(cursor)
  if (realCursor !== realRoot && !realCursor.startsWith(`${realRoot}${sep}`)) {
    throw new Error('Path escapes the vault')
  }
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error('Symlinks are not editable')
  return { path: target, relative: rel }
}

function listTree(settings: Settings): TreeNode[] {
  const root = vaultRoot(settings)
  let count = 0
  const walk = (dir: string, rel: string, depth: number): Array<TreeDir | TreeFile> => {
    if (depth > 12 || count >= MAX_TREE_ENTRIES) return []
    const entries = readdirSync(dir, { withFileTypes: true })
      .filter(entry => !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name))
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }))
    const nodes: Array<TreeDir | TreeFile> = []
    for (const entry of entries) {
      if (count >= MAX_TREE_ENTRIES) break
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`
      const childPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        const children = walk(childPath, childRel, depth + 1)
        if (children.length > 0) {
          nodes.push({ type: 'dir', name: entry.name, path: childRel, children })
          count += 1
        }
        continue
      }
      if (!entry.isFile() || !isNote(entry.name)) continue
      const stats = statSync(childPath)
      nodes.push({ type: 'file', name: entry.name, path: childRel, mtime: stats.mtimeMs, size: stats.size })
      count += 1
    }
    const dirs = nodes.filter((node): node is TreeDir => node.type === 'dir')
    const files = nodes.filter((node): node is TreeFile => node.type === 'file')
    return [...dirs, ...files]
  }
  return walk(root, '', 0)
}

function readAsset(settings: Settings, path: string): { body: Buffer; type: string } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  const type = IMAGE_TYPES.get(extname(target.relative).toLowerCase())
  if (type === undefined) throw new Error('Only images can be served here')
  const stats = statSync(target.path)
  if (!stats.isFile()) throw new Error('Not a file')
  if (stats.size > 20 * 1024 * 1024) throw new Error('This image is larger than 20 MB')
  return { body: readFileSync(target.path), type }
}

function readNote(settings: Settings, path: string): { path: string; content: string; mtime: number; size: number } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  if (!isNote(target.relative)) throw new Error('Only Markdown files can be opened')
  const stats = statSync(target.path)
  if (!stats.isFile()) throw new Error('Not a file')
  if (stats.size > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
  return { path: target.relative, content: readFileSync(target.path, 'utf8'), mtime: stats.mtimeMs, size: stats.size }
}

function atomicWrite(path: string, content: string): void {
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`)
  try {
    writeFileSync(temporary, content, 'utf8')
    renameSync(temporary, path)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

function copyToTrash(settings: Settings, path: string): string {
  const root = vaultRoot(settings)
  const trash = join(root, '.dsh-kb-trash')
  mkdirSync(trash, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const destination = join(trash, `${stamp}-${randomUUID().slice(0, 8)}-${basename(path)}`)
  copyFileSync(path, destination)
  return relative(root, destination).split(sep).join('/')
}

function overwriteNote(settings: Settings, path: string, content: string, expectedMtime: number | null): { path: string; mtime: number; backup: string } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'write')
  if (!isNote(target.relative)) throw new Error('Notes must use .md or .markdown')
  if (!existsSync(target.path)) throw new Error('This note was removed on disk')
  const stats = statSync(target.path)
  if (!stats.isFile()) throw new Error('Not a file')
  if (expectedMtime === null || Math.abs(stats.mtimeMs - expectedMtime) > 1.5) {
    if (stats.size > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
    const conflict = Object.assign(new Error('The file changed on disk again'), {
      status: 409,
      current: readFileSync(target.path, 'utf8'),
      mtime: stats.mtimeMs,
    })
    throw conflict
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
  const backup = copyToTrash(settings, target.path)
  atomicWrite(target.path, content)
  return { path: target.relative, mtime: statSync(target.path).mtimeMs, backup }
}

function writeNote(settings: Settings, path: string, content: string, expectedMtime: number | null): { path: string; mtime: number } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'write')
  if (!isNote(target.relative)) throw new Error('Notes must use .md or .markdown')
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
  const exists = existsSync(target.path)
  if (exists) {
    const stats = statSync(target.path)
    if (!stats.isFile()) throw new Error('Not a file')
    if (expectedMtime === null) throw new Error('This note already exists')
    if (Math.abs(stats.mtimeMs - expectedMtime) > 1.5) {
      if (stats.size > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
      const conflict = Object.assign(new Error('The file changed on disk'), {
        status: 409,
        current: readFileSync(target.path, 'utf8'),
        mtime: stats.mtimeMs,
      })
      throw conflict
    }
  } else if (expectedMtime !== null) {
    throw new Error('This note was removed on disk')
  }

  mkdirSync(dirname(target.path), { recursive: true })
  atomicWrite(target.path, content)
  return { path: target.relative, mtime: statSync(target.path).mtimeMs }
}

function createNote(settings: Settings, path: string, content: string): { path: string; mtime: number } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'create')
  if (!isNote(target.relative)) throw new Error('Notes must use .md or .markdown')
  if (existsSync(target.path)) throw new Error('A note with that path already exists')
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) throw new Error('This note is larger than 5 MB')
  mkdirSync(dirname(target.path), { recursive: true })
  writeFileSync(target.path, content, { encoding: 'utf8', flag: 'wx' })
  return { path: target.relative, mtime: statSync(target.path).mtimeMs }
}

function createFolder(settings: Settings, path: string): { path: string } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'create')
  if (existsSync(target.path)) throw new Error('That folder already exists')
  mkdirSync(target.path, { recursive: true })
  return { path: target.relative }
}

function renameEntry(settings: Settings, from: string, to: string): { path: string } {
  const root = vaultRoot(settings)
  const source = insideVault(root, from, 'read')
  const target = insideVault(root, to, 'create')
  if (!existsSync(source.path)) throw new Error('The item no longer exists')
  if (existsSync(target.path)) throw new Error('The destination already exists')
  mkdirSync(dirname(target.path), { recursive: true })
  renameSync(source.path, target.path)
  return { path: target.relative }
}

function moveToTrash(settings: Settings, path: string): { path: string } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  if (!existsSync(target.path)) throw new Error('The item no longer exists')
  const trash = join(root, '.dsh-kb-trash')
  mkdirSync(trash, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const destination = join(trash, `${stamp}-${randomUUID().slice(0, 8)}-${basename(target.path)}`)
  renameSync(target.path, destination)
  return { path: relative(root, destination).split(sep).join('/') }
}

function countNotes(nodes: TreeNode[]): number {
  let total = 0
  for (const node of nodes) {
    if (node.type === 'file') total += 1
    else total += countNotes(node.children)
  }
  return total
}

function ensureDaily(settings: Settings): { path: string; created: boolean } {
  const date = new Date()
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const dir = cleanRelative(settings.dailyDir)
  const path = dir === '' ? `${stamp}.md` : `${dir}/${stamp}.md`
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'write')
  if (!existsSync(target.path)) {
    const content = settings.dailyTemplate.replaceAll('{date}', stamp).replaceAll('{title}', stamp)
    createNote(settings, path, content)
    return { path, created: true }
  }
  return { path, created: false }
}

function searchVault(settings: Settings, query: string): SearchHit[] {
  const root = vaultRoot(settings)
  const needle = query.trim().toLocaleLowerCase()
  if (needle === '') return []
  const hits: SearchHit[] = []
  let visited = 0
  const walk = (dir: string, rel: string): void => {
    if (visited >= MAX_SEARCH_FILES) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (visited >= MAX_SEARCH_FILES) break
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      const childPath = join(dir, entry.name)
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.isDirectory()) {
        walk(childPath, childRel)
        continue
      }
      if (!entry.isFile() || !isNote(entry.name)) continue
      visited += 1
      try {
        const stats = statSync(childPath)
        if (stats.size > MAX_FILE_BYTES) continue
        const cached = searchCache.get(childPath)
        const content = cached !== undefined && Math.abs(cached.mtime - stats.mtimeMs) < 1
          ? cached.text
          : readFileSync(childPath, 'utf8')
        if (cached === undefined || Math.abs(cached.mtime - stats.mtimeMs) >= 1) {
          if (stats.size <= 1024 * 1024) {
            if (searchCacheBytes + content.length > MAX_SEARCH_CACHE_BYTES) {
              searchCache.clear()
              searchCacheBytes = 0
            }
            if (cached !== undefined) searchCacheBytes -= cached.text.length
            searchCache.set(childPath, { mtime: stats.mtimeMs, text: content })
            searchCacheBytes += content.length
          }
        }
        const lower = content.toLocaleLowerCase()
        const index = lower.indexOf(needle)
        const title = entry.name.replace(/\.(md|markdown)$/i, '')
        const titleHit = title.toLocaleLowerCase().includes(needle)
        if (index === -1 && !titleHit) continue
        let matches = 0
        let cursor = 0
        while (matches < 99) {
          const at = lower.indexOf(needle, cursor)
          if (at === -1) break
          matches += 1
          cursor = at + needle.length
        }
        const lineStart = index === -1 ? 0 : content.lastIndexOf('\n', index - 1) + 1
        const lineEnd = index === -1 ? Math.min(content.length, 160) : content.indexOf('\n', index)
        const raw = content.slice(lineStart, lineEnd === -1 ? Math.min(content.length, lineStart + 220) : lineEnd)
        const excerpt = raw.replace(/^#{1,6}\s+/, '').replace(/[*_`>[\]]/g, '').trim().slice(0, 180)
        hits.push({ path: childRel, title, excerpt, matches: matches + (titleHit ? 10 : 0) })
      } catch {
        // A single unreadable note must not stop the search.
      }
    }
  }
  walk(root, '')
  return hits.sort((left, right) => right.matches - left.matches || left.title.localeCompare(right.title)).slice(0, 50)
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(payload)
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new Error('Request body is too large')
    chunks.push(buffer)
  }
  if (size === 0) return {}
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Expected a JSON object')
  return parsed as Record<string, unknown>
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function safeOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  const host = request.headers.host
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function apply(ctx: PluginScope): void {
  let loaded = loadSettings()
  let settings = loaded.settings
  let lastError = loaded.error

  const state = () => {
    let tree: TreeNode[] = []
    let error = lastError
    let configured = settings.vault !== ''
    if (configured) {
      try {
        tree = listTree(settings)
        lastError = ''
        error = ''
      } catch (failure) {
        error = message(failure)
      }
    }
    return {
      configured,
      vault: settings.vault,
      name: settings.vault === '' ? '' : basename(settings.vault),
      tree,
      settings: { dailyDir: settings.dailyDir, dailyTemplate: settings.dailyTemplate },
      error,
    }
  }

  const updateSettings = (patch: Partial<Settings>): void => {
    settings = normalizeSettings({ ...settings, ...patch })
    saveSettings(settings)
    lastError = ''
  }

  const act = async (body: Record<string, unknown>) => {
    const op = text(body.op)
    switch (op) {
      case 'save':
        return writeNote(settings, text(body.path), text(body.content), numberOrNull(body.expectedMtime))
      case 'overwrite':
        return overwriteNote(settings, text(body.path), text(body.content), numberOrNull(body.expectedMtime))
      case 'create':
        return createNote(settings, text(body.path), text(body.content))
      case 'mkdir':
        return createFolder(settings, text(body.path))
      case 'rename':
        return renameEntry(settings, text(body.from), text(body.to))
      case 'delete':
        return moveToTrash(settings, text(body.path))
      case 'setVault': {
        const next = text(body.path)
        if (next === '') throw new Error('Choose a folder')
        const real = realpathSync(next)
        if (!statSync(real).isDirectory()) throw new Error('Choose a folder, not a file')
        searchCache.clear()
        searchCacheBytes = 0
        updateSettings({ vault: real })
        return { vault: real }
      }
      case 'updateSettings':
        updateSettings({
          dailyDir: text(body.dailyDir) || settings.dailyDir,
          dailyTemplate: typeof body.dailyTemplate === 'string' ? body.dailyTemplate : settings.dailyTemplate,
        })
        return { settings: { dailyDir: settings.dailyDir, dailyTemplate: settings.dailyTemplate } }
      default:
        throw new Error('Unknown action')
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/state',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      sendJson(response, 200, state())
    },
  }), 'knowledge base: state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/note',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        sendJson(response, 200, readNote(settings, url.searchParams.get('path') ?? ''))
      } catch (error) {
        sendJson(response, 404, { error: message(error) })
      }
    },
  }), 'knowledge base: note route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/asset',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        const asset = readAsset(settings, url.searchParams.get('path') ?? '')
        response.writeHead(200, {
          'content-type': asset.type,
          'content-length': String(asset.body.length),
          'cache-control': 'private, max-age=60',
          'x-content-type-options': 'nosniff',
        })
        response.end(asset.body)
      } catch (error) {
        sendJson(response, 404, { error: message(error) })
      }
    },
  }), 'knowledge base: asset route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/search',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        sendJson(response, 200, { hits: searchVault(settings, url.searchParams.get('q') ?? '') })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: search route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/act',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      if (!safeOrigin(request) || request.headers['x-dsh-kb'] !== '1') {
        sendJson(response, 403, { error: 'Request rejected' })
        return
      }
      try {
        const body = await readJson(request)
        sendJson(response, 200, { ok: true, ...(await act(body) as object) })
      } catch (error) {
        const status = typeof (error as { status?: unknown }).status === 'number'
          ? (error as { status: number }).status
          : 400
        sendJson(response, status, {
          error: message(error),
          ...(typeof (error as { current?: unknown }).current === 'string'
            ? { current: (error as { current: string }).current, mtime: (error as { mtime: number }).mtime }
            : {}),
        })
      }
    },
  }), 'knowledge base: action route')

  ctx.inject(['commands'], (scope: CommandScope) => {
    scope.effect(() => scope.commands.register({
      name: 'kb',
      description: 'Inspect the personal knowledge base or create today\'s daily note',
      input: { hint: '<status|today|search <text>|open <path>>' },
      async handler({ rawInput }) {
        const input = rawInput.trim()
        const [sub = 'status', ...rest] = input.split(/\s+/).filter(Boolean)
        try {
          if (sub === 'status') {
            if (settings.vault === '') return { kind: 'success', text: 'No vault chosen. Open Notes in the sidebar to choose a folder.' }
            return { kind: 'success', text: `Vault: ${settings.vault}\nMarkdown notes: ${countNotes(listTree(settings))}` }
          }
          if (sub === 'today') {
            const daily = ensureDaily(settings)
            return { kind: 'success', text: `${daily.created ? 'Created' : 'Opened'} daily note: ${daily.path}` }
          }
          if (sub === 'search') {
            const query = rest.join(' ').trim()
            if (query === '') return { kind: 'error', text: 'Usage: /kb search <text>' }
            const hits = searchVault(settings, query)
            if (hits.length === 0) return { kind: 'success', text: `No notes match "${query}".` }
            return {
              kind: 'success',
              text: hits.slice(0, 10).map(hit => `${hit.path}\n  ${hit.excerpt}`).join('\n'),
            }
          }
          if (sub === 'open') {
            const path = rest.join(' ').trim()
            if (path === '') return { kind: 'error', text: 'Usage: /kb open <vault path>' }
            const note = readNote(settings, path)
            const body = note.content.length > 4000 ? `${note.content.slice(0, 4000)}\n...` : note.content
            return { kind: 'success', text: `${note.path}\n\n${body}` }
          }
          return { kind: 'error', text: 'Subcommands: status, today, search <text>, open <path>' }
        } catch (error) {
          return { kind: 'error', text: message(error) }
        }
      },
    }), 'knowledge base: /kb command')
  })
}
