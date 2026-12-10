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
const clientErrorPath = join(here, 'client-errors.log')
const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const MAX_IMAGE_BYTES = 12 * 1024 * 1024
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

export interface Settings {
  vault: string
  dailyDir: string
  dailyTemplate: string
  recentVaults: string[]
  dirIcons: Record<string, string>
}

const DEFAULT_TEMPLATE = '# {date}\n\n## Notes\n\n'

const DEFAULTS: Settings = {
  vault: '',
  dailyDir: 'Daily',
  dailyTemplate: DEFAULT_TEMPLATE,
  recentVaults: [],
  dirIcons: {},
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

interface Backlink {
  path: string
  title: string
  excerpt: string
}

interface TrashEntry {
  trash: string
  original: string
  deletedAt: string
}

interface TagInfo {
  tag: string
  count: number
  paths: string[]
}

interface BrokenLink {
  from: string
  target: string
  line: number
  kind: 'wiki' | 'markdown'
}

interface OrphanNote {
  path: string
  title: string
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
  const recentVaults = Array.isArray(value.recentVaults)
    ? value.recentVaults.filter((entry): entry is string => typeof entry === 'string' && entry !== '').slice(0, 8)
    : []
  return { vault, dailyDir, dailyTemplate, recentVaults, dirIcons: normalizeDirIcons(value.dirIcons) }
}

/** Directory icons arrive from the client, so cap the map and drop foreign shapes. */
export function normalizeDirIcons(input: unknown): Record<string, string> {
  const value = typeof input === 'object' && input !== null && !Array.isArray(input) ? input as Record<string, unknown> : {}
  const icons: Record<string, string> = {}
  for (const [path, icon] of Object.entries(value)) {
    if (Object.keys(icons).length >= 1000) break
    if (!path.startsWith('/') || path.length > 4096) continue
    if (typeof icon !== 'string' || icon === '' || icon.length > 40) continue
    icons[path] = icon
  }
  return icons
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

export function listTree(settings: Settings): TreeNode[] {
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
        nodes.push({ type: 'dir', name: entry.name, path: childRel, children })
        count += 1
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


export function uploadImage(settings: Settings, notePath: string, name: string, data: string): { path: string } {
  const root = vaultRoot(settings)
  const note = notePath === '' ? '' : assertRelative(notePath)
  const extension = extname(name).toLowerCase()
  if (!IMAGE_TYPES.has(extension)) throw new Error('Only png, jpeg, gif, webp, and avif images are supported')
  const buffer = Buffer.from(data, 'base64')
  if (buffer.length === 0) throw new Error('The image is empty')
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('The image is larger than 12 MB')
  const folder = note === '' || dirname(note) === '.' ? 'assets' : `${dirname(note)}/assets`
  const stem = basename(name, extension)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'image'
  let relativePath = `${folder}/${stem}${extension}`
  let counter = 2
  while (existsSync(join(root, relativePath))) {
    relativePath = `${folder}/${stem}-${counter}${extension}`
    counter += 1
  }
  const target = insideVault(root, relativePath, 'create')
  mkdirSync(dirname(target.path), { recursive: true })
  writeFileSync(target.path, buffer, { flag: 'wx' })
  return { path: target.relative }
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


function trashDirectory(settings: Settings): string {
  return join(vaultRoot(settings), '.dsh-kb-trash')
}

function readTrashIndex(settings: Settings): TrashEntry[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(trashDirectory(settings), 'index.json'), 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is TrashEntry => (
      typeof entry === 'object' && entry !== null
      && typeof (entry as TrashEntry).trash === 'string'
      && typeof (entry as TrashEntry).original === 'string'
      && typeof (entry as TrashEntry).deletedAt === 'string'
    ))
  } catch {
    return []
  }
}

function writeTrashIndex(settings: Settings, entries: TrashEntry[]): void {
  const trash = trashDirectory(settings)
  mkdirSync(trash, { recursive: true })
  atomicWrite(join(trash, 'index.json'), `${JSON.stringify(entries, null, 2)}\n`)
}

export function listTrash(settings: Settings): TrashEntry[] {
  const trash = trashDirectory(settings)
  if (!existsSync(trash)) return []
  const indexed = readTrashIndex(settings)
  const known = new Set(indexed.map(entry => entry.trash))
  const entries = [...indexed]
  for (const name of readdirSync(trash)) {
    if (name === 'index.json' || name === 'backups' || name.startsWith('.') || known.has(name)) continue
    entries.push({ trash: name, original: '', deletedAt: '' })
  }
  return entries
    .filter(entry => existsSync(join(trash, entry.trash)))
    .sort((left, right) => right.deletedAt.localeCompare(left.deletedAt))
}

export function restoreTrash(settings: Settings, trashName: string): { path: string } {
  if (trashName === '' || basename(trashName) !== trashName || trashName.includes('\\') || trashName.startsWith('.')) {
    throw new Error('Invalid trash entry')
  }
  const trash = trashDirectory(settings)
  const source = join(trash, trashName)
  if (!existsSync(source)) throw new Error('That trash entry no longer exists')
  const entries = readTrashIndex(settings)
  const entry = entries.find(candidate => candidate.trash === trashName)
  if (entry === undefined || entry.original === '') throw new Error('This entry has no original path')
  const root = vaultRoot(settings)
  const target = insideVault(root, entry.original, 'create')
  if (existsSync(target.path)) throw new Error('The original path is occupied')
  mkdirSync(dirname(target.path), { recursive: true })
  renameSync(source, target.path)
  writeTrashIndex(settings, entries.filter(candidate => candidate.trash !== trashName))
  return { path: target.relative }
}

export function purgeTrash(settings: Settings, trashName: string): { removed: string } {
  if (trashName === '' || basename(trashName) !== trashName || trashName.includes('\\') || trashName.startsWith('.')) {
    throw new Error('Invalid trash entry')
  }
  const trash = trashDirectory(settings)
  const target = join(trash, trashName)
  if (!existsSync(target)) throw new Error('That trash entry no longer exists')
  rmSync(target, { recursive: true, force: true })
  writeTrashIndex(settings, readTrashIndex(settings).filter(candidate => candidate.trash !== trashName))
  return { removed: trashName }
}

function copyToTrash(settings: Settings, path: string): string {
  const root = vaultRoot(settings)
  const trash = join(root, '.dsh-kb-trash', 'backups')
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

export function relativeNotePath(fromNote: string, toNote: string): string {
  const from = fromNote.split('/').slice(0, -1)
  const to = toNote.split('/')
  let shared = 0
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1
  return [...from.slice(shared).map(() => '..'), ...to.slice(shared)].join('/')
}

function rewriteNoteLinks(content: string, notePath: string, oldRel: string, newRel: string): { content: string; changes: number } {
  const oldNoExt = oldRel.replace(/\.(md|markdown)$/i, '')
  const newNoExt = newRel.replace(/\.(md|markdown)$/i, '')
  const oldTitle = basename(oldRel).replace(/\.(md|markdown)$/i, '')
  const newTitle = basename(newRel).replace(/\.(md|markdown)$/i, '')
  let changes = 0
  let inFence = false
  const lines = content.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      return line
    }
    if (inFence) return line
    let next = line.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(\|[^\]]*)?\]\]/g, (match, rawTarget: string, section?: string, alias?: string) => {
      const target = rawTarget.trim()
      const exact = target === oldRel || target === oldNoExt
      const byTitle = target === oldTitle && !target.includes('/')
      if (!exact && !byTitle) return match
      changes += 1
      return `[[${exact ? newNoExt : newTitle}${section ?? ''}${alias ?? ''}]]`
    })
    next = next.replace(/(!?)\[([^\]]*)\]\((<[^>]+>|[^)\s]+)\)/g, (match, image: string, label: string, rawHref: string) => {
      if (image === '!') return match
      const href = rawHref.replace(/^<|>$/g, '')
      if (normalizeLinkPath(notePath, href) !== oldRel) return match
      changes += 1
      const relativeTarget = href.startsWith('/') ? `/${newRel}` : relativeNotePath(notePath, newRel)
      const wrapped = rawHref.startsWith('<') || /\s/.test(relativeTarget) ? `<${relativeTarget}>` : relativeTarget
      return `[${label}](${wrapped})`
    })
    return next
  })
  return { content: lines.join('\n'), changes }
}

function updateLinks(settings: Settings, oldRel: string, newRel: string): { updated: number; warning: string } {
  const root = vaultRoot(settings)
  let updated = 0
  let warning = ''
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
        const original = readFileSync(childPath, 'utf8')
        const rewritten = rewriteNoteLinks(original, childRel, oldRel, newRel)
        if (rewritten.changes === 0) continue
        copyToTrash(settings, childPath)
        atomicWrite(childPath, rewritten.content)
        updated += 1
      } catch (error) {
        warning = message(error)
      }
    }
  }
  walk(root, '')
  return { updated, warning }
}

export function renameEntry(settings: Settings, from: string, to: string, updateBacklinks = false): { path: string; updated: number; warning: string } {
  const root = vaultRoot(settings)
  const source = insideVault(root, from, 'read')
  const target = insideVault(root, to, 'create')
  if (!existsSync(source.path)) throw new Error('The item no longer exists')
  if (existsSync(target.path)) throw new Error('The destination already exists')
  mkdirSync(dirname(target.path), { recursive: true })
  const wasNote = isNote(source.relative)
  const oldRel = source.relative
  renameSync(source.path, target.path)
  if (!wasNote || !updateBacklinks) return { path: target.relative, updated: 0, warning: '' }
  return { path: target.relative, ...updateLinks(settings, oldRel, target.relative) }
}

export function moveToTrash(settings: Settings, path: string): { path: string } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  if (!existsSync(target.path)) throw new Error('The item no longer exists')
  const trash = join(root, '.dsh-kb-trash')
  mkdirSync(trash, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const name = `${stamp}-${randomUUID().slice(0, 8)}-${basename(target.path)}`
  const destination = join(trash, name)
  renameSync(target.path, destination)
  writeTrashIndex(settings, [
    { trash: name, original: target.relative, deletedAt: new Date().toISOString() },
    ...readTrashIndex(settings),
  ])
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


function normalizeLinkPath(from: string, raw: string): string {
  const href = raw.replace(/^<|>$/g, '').split('#')[0] ?? ''
  if (href === '' || /^[a-z][a-z0-9+.-]*:/i.test(href)) return ''
  const base = href.startsWith('/') ? [] : from.split('/').slice(0, -1)
  const parts = [...base, ...href.replace(/^\/+/, '').split('/')]
  const normalized: string[] = []
  for (const part of parts) {
    let decoded = part
    try {
      decoded = decodeURIComponent(part)
    } catch {
      // Keep malformed escapes literal.
    }
    if (decoded === '' || decoded === '.') continue
    if (decoded === '..') normalized.pop()
    else normalized.push(decoded)
  }
  const path = normalized.join('/')
  return /\.(md|markdown)$/i.test(path) ? path : `${path}.md`
}

function linkMatches(from: string, raw: string, target: string, wiki: boolean): boolean {
  if (wiki) {
    const clean = raw.split('|')[0]?.split('#')[0]?.trim() ?? ''
    if (clean === '') return false
    const wanted = /\.(md|markdown)$/i.test(clean) ? clean : `${clean}.md`
    if (wanted === target) return true
    if (target.endsWith(`/${wanted}`)) return true
    return basename(target).replace(/\.(md|markdown)$/i, '') === basename(wanted).replace(/\.(md|markdown)$/i, '')
      && (clean.includes('/') === false)
  }
  return normalizeLinkPath(from, raw) === target
}


export function extractTags(content: string): string[] {
  const tags = new Set<string>()
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(content)
  if (frontmatter !== null) {
    const block = frontmatter[1]
    const inline = /^tags\s*:\s*\[([^\]]*)\]/im.exec(block)
    if (inline !== null) {
      for (const value of inline[1].split(',')) {
        const tag = value.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '')
        if (tag !== '') tags.add(tag)
      }
    } else {
      const list = /^tags\s*:\s*\n((?:\s*-\s*.+\n?)+)/im.exec(block)
      if (list !== null) {
        for (const line of list[1].split('\n')) {
          const tag = line.replace(/^\s*-\s*/, '').trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '')
          if (tag !== '') tags.add(tag)
        }
      } else {
        const single = /^tags\s*:\s*([^\n]+)/im.exec(block)
        if (single !== null) {
          const tag = single[1].trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '')
          if (tag !== '') tags.add(tag)
        }
      }
    }
  }
  const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
  for (const match of withoutCode.matchAll(/(^|[\s(])#([\p{L}\p{N}_/-]{1,64})/gu)) {
    const tag = match[2]
    if (tag !== '' && !/^\d+$/.test(tag)) tags.add(tag)
  }
  return [...tags]
}

export function listTags(settings: Settings): TagInfo[] {
  const root = vaultRoot(settings)
  const map = new Map<string, string[]>()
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
        for (const tag of extractTags(readFileSync(childPath, 'utf8'))) {
          const paths = map.get(tag) ?? []
          paths.push(childRel)
          map.set(tag, paths)
        }
      } catch {
        // Skip unreadable notes.
      }
    }
  }
  walk(root, '')
  return [...map.entries()]
    .map(([tag, paths]) => ({ tag, count: paths.length, paths: paths.sort() }))
    .sort((left, right) => right.count - left.count || left.tag.localeCompare(right.tag))
}

export function listBrokenLinks(settings: Settings): BrokenLink[] {
  const root = vaultRoot(settings)
  const notes = new Map<string, string[]>()
  let visited = 0
  const collect = (dir: string, rel: string): void => {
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
        collect(childPath, childRel)
        continue
      }
      if (!entry.isFile() || !isNote(entry.name)) continue
      visited += 1
      try {
        const stats = statSync(childPath)
        if (stats.size > MAX_FILE_BYTES) continue
        notes.set(childRel, readFileSync(childPath, 'utf8').split('\n'))
      } catch {
        // Skip an unreadable note.
      }
    }
  }
  collect(root, '')
  const paths = new Set(notes.keys())
  const titles = new Set([...paths].map(path => basename(path).replace(/\.(md|markdown)$/i, '')))
  const exists = (target: string): boolean => {
    const clean = target.split('#')[0]?.split('|')[0]?.trim() ?? ''
    if (clean === '') return true
    const wanted = /\.(md|markdown)$/i.test(clean) ? clean : `${clean}.md`
    if (paths.has(wanted)) return true
    return titles.has(basename(wanted).replace(/\.(md|markdown)$/i, ''))
  }
  const broken: BrokenLink[] = []
  for (const [from, lines] of notes) {
    let inFence = false
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence
        continue
      }
      if (inFence) continue
      for (const match of line.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
        if (!exists(match[1])) broken.push({ from, target: match[1], line: index + 1, kind: 'wiki' })
      }
      for (const match of line.matchAll(/(!?)\[([^\]]*)\]\((<[^>]+>|[^)\s]+)\)/g)) {
        if (match[1] === '!') continue
        const href = match[3].replace(/^<|>$/g, '')
        if (!/\.(md|markdown)(?:#.*)?$/i.test(href)) continue
        const target = normalizeLinkPath(from, href)
        if (target !== '' && !paths.has(target)) broken.push({ from, target: href, line: index + 1, kind: 'markdown' })
      }
    }
  }
  return broken.slice(0, 200)
}

export function listOrphans(settings: Settings): OrphanNote[] {
  const root = vaultRoot(settings)
  const notes = new Map<string, string>()
  const byTitle = new Map<string, string>()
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
        notes.set(childRel, readFileSync(childPath, 'utf8'))
        byTitle.set(basename(childRel).replace(/\.(md|markdown)$/i, ''), childRel)
      } catch {
        // Skip unreadable notes.
      }
    }
  }
  walk(root, '')
  const resolveWiki = (raw: string): string => {
    const clean = raw.split('|')[0]?.split('#')[0]?.trim() ?? ''
    if (clean === '') return ''
    if (notes.has(clean)) return clean
    const wanted = /\.(md|markdown)$/i.test(clean) ? clean : `${clean}.md`
    if (notes.has(wanted)) return wanted
    return byTitle.get(basename(wanted).replace(/\.(md|markdown)$/i, '')) ?? ''
  }
  const linked = new Set<string>()
  for (const [from, content] of notes) {
    const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
    for (const match of withoutCode.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
      const target = resolveWiki(match[1])
      if (target !== '' && target !== from) linked.add(target)
    }
    for (const match of withoutCode.matchAll(/(!?)\[([^\]]*)\]\((<[^>]+>|[^)\s]+)\)/g)) {
      if (match[1] === '!') continue
      const href = match[3].replace(/^<|>$/g, '')
      if (!/\.(md|markdown)(?:#.*)?$/i.test(href)) continue
      const target = normalizeLinkPath(from, href)
      if (target !== '' && target !== from && notes.has(target)) linked.add(target)
    }
  }
  return [...notes.keys()]
    .filter(path => !linked.has(path))
    .map(path => ({ path, title: basename(path).replace(/\.(md|markdown)$/i, '') }))
    .sort((left, right) => left.path.localeCompare(right.path))
}

export function getBacklinks(settings: Settings, targetPath: string): Backlink[] {
  const root = vaultRoot(settings)
  const target = assertRelative(targetPath)
  const results: Backlink[] = []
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
      if (childRel === target) continue
      try {
        const stats = statSync(childPath)
        if (stats.size > MAX_FILE_BYTES) continue
        const content = readFileSync(childPath, 'utf8')
        const wiki = /\[\[([^\]]+)\]\]/g
        const markdown = /\[[^\]]*\]\((<[^>]+>|[^)\s]+)\)/g
        let found: number | undefined
        let match: RegExpExecArray | null
        while ((match = wiki.exec(content)) !== null) {
          if (linkMatches(childRel, match[1], target, true)) {
            found = match.index
            break
          }
        }
        if (found === undefined) {
          while ((match = markdown.exec(content)) !== null) {
            if (linkMatches(childRel, match[1], target, false)) {
              found = match.index
              break
            }
          }
        }
        if (found === undefined) continue
        const lineStart = content.lastIndexOf('\n', found - 1) + 1
        const lineEnd = content.indexOf('\n', found)
        const excerpt = content.slice(lineStart, lineEnd === -1 ? content.length : lineEnd).trim().slice(0, 220)
        results.push({ path: childRel, title: basename(childRel).replace(/\.(md|markdown)$/i, ''), excerpt })
      } catch {
        // One unreadable note must not stop the scan.
      }
    }
  }
  walk(root, '')
  return results.sort((left, right) => left.path.localeCompare(right.path)).slice(0, 50)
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

function appendClientError(body: Record<string, unknown>): void {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    message: text(body.message).slice(0, 4000),
    stack: text(body.stack).slice(0, 8000),
    source: text(body.source).slice(0, 1000),
  })
  try {
    writeFileSync(clientErrorPath, `${line}\n`, { encoding: 'utf8', flag: 'a', mode: 0o600 })
  } catch {
    // Diagnostics must never break the request path.
  }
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

async function readJson(request: IncomingMessage, limit = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) throw new Error('Request body is too large')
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
      settings: { dailyDir: settings.dailyDir, dailyTemplate: settings.dailyTemplate, dirIcons: settings.dirIcons },
      recentVaults: settings.recentVaults,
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
        return renameEntry(settings, text(body.from), text(body.to), body.updateLinks === true)
      case 'delete':
        return moveToTrash(settings, text(body.path))
      case 'trashRestore':
        return restoreTrash(settings, text(body.trash))
      case 'trashDelete':
        return purgeTrash(settings, text(body.trash))
      case 'setVault': {
        const next = text(body.path)
        if (next === '') throw new Error('Choose a folder')
        const real = realpathSync(next)
        if (!statSync(real).isDirectory()) throw new Error('Choose a folder, not a file')
        searchCache.clear()
        searchCacheBytes = 0
        const recentVaults = [real, ...(settings.vault === '' ? [] : [settings.vault]), ...settings.recentVaults]
          .filter((entry, index, list) => entry !== '' && list.indexOf(entry) === index)
          .slice(0, 8)
        updateSettings({ vault: real, recentVaults })
        return { vault: real, recentVaults }
      }
      case 'updateSettings':
        updateSettings({
          dailyDir: text(body.dailyDir) || settings.dailyDir,
          dailyTemplate: typeof body.dailyTemplate === 'string' ? body.dailyTemplate : settings.dailyTemplate,
          ...(body.dirIcons === undefined ? {} : { dirIcons: normalizeDirIcons(body.dirIcons) }),
        })
        return {
          settings: { dailyDir: settings.dailyDir, dailyTemplate: settings.dailyTemplate, dirIcons: settings.dirIcons },
          recentVaults: settings.recentVaults,
        }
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
    path: '/dsh-kb/orphans',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        sendJson(response, 200, { notes: listOrphans(settings) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: orphan route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/links/broken',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        sendJson(response, 200, { links: listBrokenLinks(settings) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: broken link route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/tags',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        sendJson(response, 200, { tags: listTags(settings) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: tags route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/trash',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        sendJson(response, 200, { entries: listTrash(settings) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: trash route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/links',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        sendJson(response, 200, { backlinks: getBacklinks(settings, url.searchParams.get('path') ?? '') })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: links route')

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
    path: '/dsh-kb/upload',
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
        const body = await readJson(request, MAX_UPLOAD_BYTES)
        sendJson(response, 200, { ok: true, ...uploadImage(settings, text(body.notePath), text(body.name), text(body.data)) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: upload route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/client-error',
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
        appendClientError(await readJson(request, 64 * 1024))
        sendJson(response, 200, { ok: true })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: client error route')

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
