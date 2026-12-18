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
import {
  addLedgerItems,
  appendBlock,
  bodyOf,
  compilePracticeForm,
  extractTargetItems,
  parseDeploymentLedger,
  parseFrontmatter,
  parsePracticeForm,
  renderDeploymentLedger,
  replaceSection,
  setFrontmatterFields,
  splitFrontmatter,
  sha256,
  slugify,
  speechSegments,
  advanceStage,
  type DeploymentItem,
  type FrontmatterValue,
  type PracticePrompt,
} from './src/kai-core.ts'
import {
  geminiGenerate,
  notebookAddSource,
  notebookGenerate,
  synthesize,
  transcribeAudio,
  type GeminiContent,
  type GeminiPart,
  type KaiConfig,
  type NotebookSource,
} from './src/kai-providers.ts'
import { KaiLocalTts } from './src/kai-local-tts.ts'
import { KaiLocalAsr } from './src/kai-local-asr.ts'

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

export interface KaiSettings {
  geminiKey: string
  geminiModel: string
  geminiBaseUrl: string
  sttUrl: string
  sttKey: string
  sttModel: string
  kokoroUrl: string
  kokoroVoice: string
  vieneuUrl: string
  vieneuVoice: string
  notebookUrl: string
  notebookKey: string
  notebookId: string
  syncFolders: string[]
  syncIntervalMinutes: number
  language: string
  helperLanguage: string
}

export interface KaiSettingsView {
  geminiModel: string
  geminiBaseUrl: string
  sttUrl: string
  sttModel: string
  kokoroUrl: string
  kokoroVoice: string
  vieneuUrl: string
  vieneuVoice: string
  notebookUrl: string
  notebookId: string
  syncFolders: string[]
  syncIntervalMinutes: number
  language: string
  helperLanguage: string
  hasGeminiKey: boolean
  hasSttKey: boolean
  hasNotebookKey: boolean
}

export interface Settings {
  vault: string
  dailyDir: string
  dailyTemplate: string
  recentVaults: string[]
  dirIcons: Record<string, string>
  kai?: KaiSettings
}

const DEFAULT_TEMPLATE = '# {date}\n\n## Notes\n\n'

export const DEFAULT_KAI_SETTINGS: KaiSettings = {
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  sttUrl: '',
  sttKey: '',
  sttModel: 'cohere-transcribe-03-2026',
  kokoroUrl: '',
  kokoroVoice: 'af_heart',
  vieneuUrl: '',
  vieneuVoice: 'default',
  notebookUrl: '',
  notebookKey: '',
  notebookId: '',
  syncFolders: [],
  syncIntervalMinutes: 0,
  language: 'en',
  helperLanguage: 'vi',
}

const DEFAULTS: Settings = {
  vault: '',
  dailyDir: 'Daily',
  dailyTemplate: DEFAULT_TEMPLATE,
  recentVaults: [],
  dirIcons: {},
  kai: DEFAULT_KAI_SETTINGS,
}

const HISTORY_DIR = '.dsh-history'
const LEDGER_PATH = 'deployment-ledger.md'
const FORM_DIR = 'practice-forms'
const NOTES_DIR = 'notes'
const INBOX_DIR = 'inbox-sources'
const MAX_KAI_JOBS = 50
const MAX_KAI_AUDIO_BYTES = 16 * 1024 * 1024
const MAX_KAI_INGEST_BYTES = 24 * 1024 * 1024
const MAX_KAI_COACH_CHARS = 8000
const MAX_KAI_SPEAK_CHARS = 4000

type KaiJobStatus = 'processing' | 'ready' | 'failed'

interface KaiJob {
  id: string
  title: string
  kind: 'pdf' | 'image' | 'youtube'
  sourceUri: string
  status: KaiJobStatus
  step: string
  notePath: string
  practiceFormPath: string
  error: string
  createdAt: string
  updatedAt: string
}

interface KaiSyncState {
  busy: boolean
  lastAt: string
  synced: number
  skipped: number
  failed: number
  error: string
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

interface SpeechToTextService {
  resolve(request: { audio: Uint8Array; language?: string }): { provider: unknown; audio: Uint8Array; language: string }
  transcribe(spec: { provider: unknown; audio: Uint8Array; language: string }, signal: AbortSignal): Promise<{ text: string }>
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
  return {
    vault,
    dailyDir,
    dailyTemplate,
    recentVaults,
    dirIcons: normalizeDirIcons(value.dirIcons),
    kai: normalizeKai(value.kai),
  }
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

/** Merge credential and endpoint fields. Empty secrets keep the stored value. */
export function normalizeKai(input: unknown, previous: KaiSettings = DEFAULT_KAI_SETTINGS): KaiSettings {
  const value = typeof input === 'object' && input !== null && !Array.isArray(input) ? input as Record<string, unknown> : {}
  const stringValue = (key: keyof KaiSettings, fallback: string): string => {
    const candidate = value[key]
    return typeof candidate === 'string' ? candidate.trim().slice(0, 4096) : fallback
  }
  const requiredValue = (key: keyof KaiSettings, fallback: string): string => {
    const candidate = value[key]
    return typeof candidate === 'string' && candidate.trim() !== '' ? candidate.trim().slice(0, 4096) : fallback
  }
  const secret = (key: keyof KaiSettings, fallback: string): string => {
    const candidate = value[key]
    return typeof candidate === 'string' && candidate.trim() !== '' ? candidate.trim().slice(0, 16_384) : fallback
  }
  const folders = Array.isArray(value.syncFolders)
    ? value.syncFolders
        .filter((entry): entry is string => typeof entry === 'string')
        .map(entry => cleanRelative(entry))
        .filter(entry => entry !== '' && !entry.split('/').some(part => part === '..' || part.startsWith('.')))
        .slice(0, 24)
    : previous.syncFolders
  const intervalCandidate = typeof value.syncIntervalMinutes === 'number' ? value.syncIntervalMinutes : previous.syncIntervalMinutes
  const syncIntervalMinutes = Number.isFinite(intervalCandidate)
    ? Math.max(0, Math.min(1440, Math.round(intervalCandidate)))
    : previous.syncIntervalMinutes
  return {
    geminiKey: secret('geminiKey', previous.geminiKey),
    geminiModel: requiredValue('geminiModel', previous.geminiModel),
    geminiBaseUrl: requiredValue('geminiBaseUrl', previous.geminiBaseUrl),
    sttUrl: stringValue('sttUrl', previous.sttUrl),
    sttKey: secret('sttKey', previous.sttKey),
    sttModel: requiredValue('sttModel', previous.sttModel),
    kokoroUrl: stringValue('kokoroUrl', previous.kokoroUrl),
    kokoroVoice: requiredValue('kokoroVoice', previous.kokoroVoice),
    vieneuUrl: stringValue('vieneuUrl', previous.vieneuUrl),
    vieneuVoice: requiredValue('vieneuVoice', previous.vieneuVoice),
    notebookUrl: stringValue('notebookUrl', previous.notebookUrl),
    notebookKey: secret('notebookKey', previous.notebookKey),
    notebookId: stringValue('notebookId', previous.notebookId),
    syncFolders: folders,
    syncIntervalMinutes,
    language: requiredValue('language', previous.language),
    helperLanguage: requiredValue('helperLanguage', previous.helperLanguage),
  }
}

export function kaiSettings(settings: Settings): KaiSettings {
  return settings.kai ?? DEFAULT_KAI_SETTINGS
}

export function kaiSettingsView(settings: Settings): KaiSettingsView {
  const kai = kaiSettings(settings)
  return {
    geminiModel: kai.geminiModel,
    geminiBaseUrl: kai.geminiBaseUrl,
    sttUrl: kai.sttUrl,
    sttModel: kai.sttModel,
    kokoroUrl: kai.kokoroUrl,
    kokoroVoice: kai.kokoroVoice,
    vieneuUrl: kai.vieneuUrl,
    vieneuVoice: kai.vieneuVoice,
    notebookUrl: kai.notebookUrl,
    notebookId: kai.notebookId,
    syncFolders: kai.syncFolders,
    syncIntervalMinutes: kai.syncIntervalMinutes,
    language: kai.language,
    helperLanguage: kai.helperLanguage,
    hasGeminiKey: kai.geminiKey !== '',
    hasSttKey: kai.sttKey !== '',
    hasNotebookKey: kai.notebookKey !== '',
  }
}

function kaiConfig(settings: Settings): KaiConfig {
  const kai = kaiSettings(settings)
  return {
    geminiKey: kai.geminiKey,
    geminiModel: kai.geminiModel,
    geminiBaseUrl: kai.geminiBaseUrl,
    sttUrl: kai.sttUrl,
    sttKey: kai.sttKey,
    sttModel: kai.sttModel,
    kokoroUrl: kai.kokoroUrl,
    kokoroVoice: kai.kokoroVoice,
    vieneuUrl: kai.vieneuUrl,
    vieneuVoice: kai.vieneuVoice,
    notebookUrl: kai.notebookUrl,
    notebookKey: kai.notebookKey,
    notebookId: kai.notebookId,
    language: kai.language,
    helperLanguage: kai.helperLanguage,
  }
}

type KaiEnvTextField =
  | 'geminiKey' | 'geminiModel' | 'geminiBaseUrl'
  | 'sttUrl' | 'sttKey' | 'sttModel'
  | 'kokoroUrl' | 'kokoroVoice' | 'vieneuUrl' | 'vieneuVoice'
  | 'notebookUrl' | 'notebookKey' | 'notebookId'
  | 'language' | 'helperLanguage'

const KAI_ENV_FIELDS: ReadonlyArray<{ field: KaiEnvTextField; env: readonly string[] }> = [
  { field: 'geminiKey', env: ['GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'GOOGLE_GENAI_API_KEY', 'GEMINI_KEY', 'DSH_GEMINI_API_KEY', 'KAI_GEMINI_KEY'] },
  { field: 'geminiModel', env: ['GEMINI_MODEL', 'KAI_GEMINI_MODEL'] },
  { field: 'geminiBaseUrl', env: ['GEMINI_BASE_URL', 'GEMINI_API_BASE', 'GOOGLE_GEMINI_BASE_URL', 'KAI_GEMINI_BASE_URL'] },
  { field: 'sttUrl', env: ['COHERE_TRANSCRIBE_URL', 'COHERE_TRANSCRIBE_ENDPOINT', 'COHERE_STT_URL', 'STT_URL', 'STT_ENDPOINT', 'TRANSCRIBE_URL', 'TRANSCRIBE_ENDPOINT', 'KAI_STT_URL'] },
  { field: 'sttKey', env: ['COHERE_API_KEY', 'COHERE_TRANSCRIBE_API_KEY', 'COHERE_STT_API_KEY', 'STT_API_KEY', 'TRANSCRIBE_API_KEY', 'KAI_STT_KEY'] },
  { field: 'sttModel', env: ['COHERE_TRANSCRIBE_MODEL', 'COHERE_STT_MODEL', 'STT_MODEL', 'TRANSCRIBE_MODEL', 'KAI_STT_MODEL'] },
  { field: 'kokoroUrl', env: ['KOKORO_URL', 'KOKORO_TTS_URL', 'KOKORO_ENDPOINT', 'KOKORO_API_URL', 'KAI_KOKORO_URL'] },
  { field: 'kokoroVoice', env: ['KOKORO_VOICE', 'KAI_KOKORO_VOICE'] },
  { field: 'vieneuUrl', env: ['VIENEU_URL', 'VIENEU_TTS_URL', 'VIENEU_ENDPOINT', 'VIENEU_API_URL', 'KAI_VIENEU_URL'] },
  { field: 'vieneuVoice', env: ['VIENEU_VOICE', 'KAI_VIENEU_VOICE'] },
  { field: 'notebookUrl', env: ['GEMINI_NOTEBOOK_URL', 'NOTEBOOK_URL', 'NOTEBOOK_API_URL', 'NOTEBOOKLM_API_URL', 'KAI_NOTEBOOK_URL'] },
  { field: 'notebookKey', env: ['GEMINI_NOTEBOOK_API_KEY', 'NOTEBOOK_API_KEY', 'NOTEBOOKLM_API_KEY', 'NOTEBOOKLM_TOKEN', 'KAI_NOTEBOOK_KEY'] },
  { field: 'notebookId', env: ['GEMINI_NOTEBOOK_ID', 'NOTEBOOK_ID', 'NOTEBOOKLM_NOTEBOOK_ID', 'KAI_NOTEBOOK_ID'] },
  { field: 'language', env: ['KAI_LANGUAGE', 'KAI_TARGET_LANGUAGE'] },
  { field: 'helperLanguage', env: ['KAI_HELPER_LANGUAGE'] },
]

const KAI_AUTO_REQUIRED = ['geminiKey'] as const

function firstEnvironment(env: Record<string, string | undefined>, names: readonly string[]): { name: string; value: string } | null {
  for (const name of names) {
    const value = env[name]
    if (typeof value === 'string' && value.trim() !== '') return { name, value: value.trim() }
  }
  return null
}

/** Parse a small KEY=VALUE file; process environment still wins when both exist. */
export function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const row of content.split(/\r?\n/)) {
    let line = row.trim()
    if (line === '' || line.startsWith('#')) continue
    if (line.startsWith('export ')) line = line.slice(7).trim()
    const equals = line.indexOf('=')
    if (equals <= 0) continue
    const key = line.slice(0, equals).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    const raw = line.slice(equals + 1).trim()
    let value = raw
    const quote = raw[0]
    if (quote === '"' || quote === "'") {
      let end = -1
      for (let index = 1; index < raw.length; index += 1) {
        if (raw[index] !== quote) continue
        if (quote === '"' && raw[index - 1] === '\\') continue
        end = index
        break
      }
      value = end === -1 ? raw.slice(1) : raw.slice(1, end)
      if (quote === '"') value = value.replace(/\\"/g, '"')
    } else {
      value = raw.replace(/\s+#.*$/, '').trim()
    }
    result[key] = value
  }
  return result
}

function readKaiEnvironment(): Record<string, string | undefined> {
  try {
    const path = process.env.KAI_ENV_FILE?.trim() || join(here, '.env')
    return { ...parseEnvFile(readFileSync(path, 'utf8')), ...process.env }
  } catch {
    return { ...process.env }
  }
}

/** Resolve Mr. Kai credentials and endpoints from the launch environment without exposing values. */
export function scanKaiEnv(env: Record<string, string | undefined>): {
  patch: Partial<KaiSettings>
  found: Array<{ field: keyof KaiSettings; source: string }>
} {
  const patch: Partial<KaiSettings> = {}
  const found: Array<{ field: keyof KaiSettings; source: string }> = []
  for (const entry of KAI_ENV_FIELDS) {
    const hit = firstEnvironment(env, entry.env)
    if (hit === null) continue
    patch[entry.field] = (/key$/i.test(entry.field) ? hit.value.slice(0, 16_384) : hit.value.slice(0, 4096))
    found.push({ field: entry.field, source: hit.name })
  }
  const folders = firstEnvironment(env, ['KAI_SYNC_FOLDERS', 'NOTEBOOK_SYNC_FOLDERS'])
  if (folders !== null) {
    const values = folders.value
      .split(/[;,\n]/)
      .map(entry => cleanRelative(entry.trim()))
      .filter(entry => entry !== '' && !entry.split('/').some(part => part === '..' || part.startsWith('.')))
      .slice(0, 24)
    if (values.length > 0) {
      patch.syncFolders = values
      found.push({ field: 'syncFolders', source: folders.name })
    }
  }
  const minutes = firstEnvironment(env, ['KAI_SYNC_MINUTES', 'NOTEBOOK_SYNC_MINUTES'])
  if (minutes !== null) {
    const value = Number(minutes.value)
    if (Number.isFinite(value)) {
      patch.syncIntervalMinutes = Math.max(0, Math.min(1440, Math.round(value)))
      found.push({ field: 'syncIntervalMinutes', source: minutes.name })
    }
  }
  return { patch, found }
}

function kaiAutoMissing(config: KaiSettings): string[] {
  return KAI_AUTO_REQUIRED.filter(field => {
    const value = config[field]
    return typeof value === 'string' && value === ''
  })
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

function flattenTree(nodes: TreeNode[]): TreeFile[] {
  const result: TreeFile[] = []
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      if (node.type === 'file') result.push(node)
      else walk(node.children)
    }
  }
  walk(nodes)
  return result
}

function noteStem(path: string): string {
  return basename(path).replace(/\.(md|markdown)$/i, '')
}

function copyToHistory(settings: Settings, path: string, reason: string): string {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  const directory = join(root, HISTORY_DIR)
  mkdirSync(directory, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const label = reason.replace(/[^a-zA-Z0-9-]+/g, '-').slice(0, 24) || 'edit'
  const destination = join(directory, `${stamp}-${label}-${randomUUID().slice(0, 8)}-${basename(path)}`)
  copyFileSync(target.path, destination)
  return relative(root, destination).split(sep).join('/')
}

/** Update frontmatter on an existing note, keeping a recoverable history copy. */
function updateNoteFrontmatter(settings: Settings, path: string, fields: Record<string, FrontmatterValue | null>): { path: string; changed: boolean } {
  const root = vaultRoot(settings)
  const target = insideVault(root, path, 'read')
  const current = readFileSync(target.path, 'utf8')
  const next = setFrontmatterFields(current, fields)
  if (next === current) return { path: target.relative, changed: false }
  copyToHistory(settings, target.relative, 'frontmatter')
  const stats = statSync(target.path)
  writeNote(settings, target.relative, next, stats.mtimeMs)
  return { path: target.relative, changed: true }
}

function readLedger(settings: Settings): DeploymentItem[] {
  const root = vaultRoot(settings)
  const target = insideVault(root, LEDGER_PATH, 'read')
  if (!existsSync(target.path)) return []
  return parseDeploymentLedger(readFileSync(target.path, 'utf8'))
}

function saveLedger(settings: Settings, items: DeploymentItem[]): void {
  const root = vaultRoot(settings)
  const target = insideVault(root, LEDGER_PATH, 'create')
  const content = renderDeploymentLedger(items)
  if (existsSync(target.path)) {
    const current = readFileSync(target.path, 'utf8')
    if (current === content) return
    copyToHistory(settings, LEDGER_PATH, 'ledger')
    writeNote(settings, LEDGER_PATH, content, statSync(target.path).mtimeMs)
    return
  }
  createNote(settings, LEDGER_PATH, content)
}

function registerLedgerItems(settings: Settings, sourcePath: string, items: string[]): { added: number; total: number } {
  if (items.length === 0) return { added: 0, total: readLedger(settings).length }
  const ledger = readLedger(settings)
  const merged = addLedgerItems(ledger, items.map(item => ({ item, source: `[[${noteStem(sourcePath)}]]` })))
  if (merged.added > 0) saveLedger(settings, merged.items)
  return { added: merged.added, total: merged.items.length }
}

function firstHeading(body: string): string {
  for (const line of body.split(/\r?\n/)) {
    const match = /^#\s+(.+?)\s*#*\s*$/.exec(line)
    if (match !== null) return (match[1] ?? '').trim()
  }
  return ''
}

function createPracticeForm(settings: Settings, sourcePath: string): {
  path: string
  items: string[]
  created: boolean
  added: number
  sourcePath: string
} {
  const note = readNote(settings, sourcePath)
  const frontmatter = parseFrontmatter(note.content)
  const body = bodyOf(note.content)
  const language = typeof frontmatter.language === 'string' && frontmatter.language !== ''
    ? frontmatter.language
    : kaiSettings(settings).language
  const helperLanguage = typeof frontmatter.helper_language === 'string' && frontmatter.helper_language !== ''
    ? frontmatter.helper_language
    : kaiSettings(settings).helperLanguage
  const title = typeof frontmatter.title === 'string' && frontmatter.title.trim() !== ''
    ? frontmatter.title.trim()
    : firstHeading(body) || noteStem(note.path)
  const targetItems = extractTargetItems(body, frontmatter)
  const compiled = compilePracticeForm({
    title,
    sourceNotePath: note.path,
    body,
    language,
    helperLanguage,
    targetItems,
  })
  const formPath = `${FORM_DIR}/${slugify(noteStem(note.path))}-practice.md`
  const root = vaultRoot(settings)
  const target = insideVault(root, formPath, 'create')
  let created = false
  if (!existsSync(target.path)) {
    createNote(settings, formPath, compiled.content)
    created = true
  }
  const ledger = registerLedgerItems(settings, note.path, compiled.items)
  updateNoteFrontmatter(settings, note.path, { practice_form: `[[${noteStem(formPath)}]]` })
  return { path: formPath, items: compiled.items, created, added: ledger.added, sourcePath: note.path }
}

function listPracticeForms(settings: Settings): Array<{ path: string; title: string }> {
  return flattenTree(listTree(settings))
    .filter(file => file.path.startsWith(`${FORM_DIR}/`))
    .map(file => ({ path: file.path, title: noteStem(file.path) }))
}

const KAI_FILE_TYPES = new Map<string, string>([
  ...IMAGE_TYPES,
  ['.pdf', 'application/pdf'],
])

function safeFileName(name: string): string {
  const base = basename(name).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '')
  return base.slice(0, 120) === '' ? 'source' : base.slice(0, 120)
}

function uniqueFileIn(settings: Settings, folder: string, name: string, extension: string): string {
  const root = vaultRoot(settings)
  const safe = safeFileName(name)
  const stem = safe.replace(new RegExp(`${extension.replace('.', '\\.')}$`, 'i'), '').replace(/[^\p{L}\p{N}._-]+/gu, '-') || 'source'
  let candidate = `${folder}/${stem}${extension}`
  let counter = 2
  while (existsSync(join(root, candidate))) {
    candidate = `${folder}/${stem}-${counter}${extension}`
    counter += 1
  }
  return candidate
}

function isYouTubeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /(^|\.)(youtube\.com|youtu\.be)$/i.test(url.hostname)
  } catch {
    return false
  }
}

function youtubeTitle(value: string): string {
  try {
    const url = new URL(value)
    const id = url.hostname.endsWith('youtu.be') ? url.pathname.slice(1) : url.searchParams.get('v') ?? ''
    return id === '' ? 'YouTube source' : `YouTube ${id}`
  } catch {
    return 'YouTube source'
  }
}

function generatedNoteTitle(markdown: string, fallback: string): string {
  return firstHeading(bodyOf(markdown)) || fallback
}

function notebookReady(settings: Settings): boolean {
  const kai = kaiSettings(settings)
  return kai.notebookUrl !== '' && kai.notebookId !== ''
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
  const localTts = new KaiLocalTts(here)
  ctx.effect(() => () => { localTts.dispose() }, 'knowledge base: built-in TTS worker')
  const localAsr = new KaiLocalAsr(here)
  ctx.effect(() => () => { localAsr.dispose() }, 'knowledge base: built-in Cohere worker')
  const builtinTtsState = (): Record<string, unknown> => {
    const status = localTts.status()
    return {
      installed: status.installed,
      installing: status.installing,
      error: status.error,
      kokoroReady: status.kokoroReady,
      vieneuReady: status.vieneuReady,
    }
  }
  let speechToText: SpeechToTextService | null = null
  ctx.inject(['speechToText'], (scope) => {
    speechToText = (scope as unknown as { speechToText: SpeechToTextService }).speechToText
    scope.effect(() => () => { speechToText = null }, 'knowledge base: built-in speech input')
  })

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
      settings: { dailyDir: settings.dailyDir, dailyTemplate: settings.dailyTemplate, dirIcons: settings.dirIcons, kai: kaiSettingsView(settings) },
      recentVaults: settings.recentVaults,
      error,
    }
  }

  const updateSettings = (patch: Partial<Settings>): void => {
    settings = normalizeSettings({ ...settings, ...patch })
    saveSettings(settings)
    lastError = ''
  }

  let kaiJobs: KaiJob[] = []
  const syncState: KaiSyncState = { busy: false, lastAt: '', synced: 0, skipped: 0, failed: 0, error: '' }

  const putJob = (job: KaiJob): void => {
    const next = kaiJobs.filter(entry => entry.id !== job.id)
    next.unshift(job)
    kaiJobs = next.slice(0, MAX_KAI_JOBS)
  }

  const kaiState = (): Record<string, unknown> => {
    let deployment: DeploymentItem[] = []
    let practiceForms: Array<{ path: string; title: string }> = []
    if (settings.vault !== '') {
      try {
        deployment = readLedger(settings)
        practiceForms = listPracticeForms(settings)
      } catch {
        // An unavailable vault leaves this panel empty; the main view reports the error.
      }
    }
    const kai = kaiSettings(settings)
    const builtin = localTts.status()
    const sttProvider = localAsr.installed() ? 'builtin' : kai.sttUrl !== '' ? 'cohere' : speechToText !== null ? 'dsh' : 'none'
    return {
      ready: {
        gemini: kai.geminiKey !== '',
        stt: sttProvider !== 'none',
        sttProvider,
        ttsKokoro: builtin.installed || kai.kokoroUrl !== '',
        ttsVieneu: builtin.installed || kai.vieneuUrl !== '',
        notebook: notebookReady(settings),
      },
      builtinTts: builtinTtsState(),
      builtinAsr: localAsr.status(),
      language: kai.language,
      helperLanguage: kai.helperLanguage,
      deployment,
      practiceForms,
      jobs: kaiJobs,
      sync: {
        ...syncState,
        configured: notebookReady(settings),
        folders: kai.syncFolders,
        intervalMinutes: kai.syncIntervalMinutes,
      },
    }
  }

  const noteTags = (path: string): string[] => {
    try {
      return extractTags(readNote(settings, path).content).map(tag => tag.toLocaleLowerCase())
    } catch {
      return []
    }
  }

  const frontmatterFromTool = (raw: unknown): Record<string, FrontmatterValue> => {
    if (raw === undefined || raw === null || raw === '') return {}
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('frontmatter must be a JSON object')
    const fields: Record<string, FrontmatterValue> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^[A-Za-z0-9_.-]+$/.test(key)) continue
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') fields[key] = value
      else if (Array.isArray(value)) fields[key] = value.filter((entry): entry is string => typeof entry === 'string').slice(0, 50)
    }
    return fields
  }

  const applyAttempt = (itemIdValue: string, mode: string, success: boolean, correction: string): Record<string, unknown> => {
    if (itemIdValue === '') throw new Error('itemId is required')
    const ledger = readLedger(settings)
    const target = ledger.find(entry => entry.id === itemIdValue) ?? ledger.find(entry => entry.item.toLocaleLowerCase() === itemIdValue.toLocaleLowerCase())
    if (target === undefined) throw new Error('That deployment item does not exist')
    const nextStage = advanceStage(target.stage, mode, success)
    const updated: DeploymentItem = {
      ...target,
      stage: nextStage,
      attempts: target.attempts + 1,
      note: correction === '' ? target.note : correction.slice(0, 300),
      updatedAt: new Date().toISOString(),
    }
    saveLedger(settings, ledger.map(entry => entry.id === target.id ? updated : entry))
    return {
      id: updated.id,
      item: updated.item,
      stage: updated.stage,
      previousStage: target.stage,
      attempts: updated.attempts,
    }
  }

  const executeKaiTool = (name: string, args: Record<string, unknown>): { response: Record<string, unknown>; detail: string } => {
    const operation = text(args.operation)
    switch (name) {
      case 'search_notes': {
        const query = text(args.query).trim()
        if (query === '') throw new Error('query is required')
        const folder = cleanRelative(text(args.folder))
        const wantedTags = Array.isArray(args.tags)
          ? args.tags.filter((entry): entry is string => typeof entry === 'string').map(entry => entry.toLocaleLowerCase()).filter(Boolean)
          : []
        let hits = searchVault(settings, query)
        if (folder !== '') hits = hits.filter(hit => hit.path === folder || hit.path.startsWith(`${folder}/`))
        if (wantedTags.length > 0) {
          hits = hits.filter(hit => {
            const tags = noteTags(hit.path)
            return wantedTags.every(tag => tags.includes(tag))
          })
        }
        hits = hits.slice(0, 12)
        return { response: { query, hits }, detail: `${hits.length} matches` }
      }
      case 'read_note': {
        const note = readNote(settings, text(args.path))
        const content = note.content.length > 20_000 ? `${note.content.slice(0, 20_000)}\n...(truncated)` : note.content
        return { response: { path: note.path, content, mtime: note.mtime }, detail: note.path }
      }
      case 'create_note': {
        const rawPath = text(args.path).trim()
        if (rawPath === '') throw new Error('path is required')
        const path = /\.(md|markdown)$/i.test(rawPath) ? rawPath : `${rawPath}.md`
        const fields = frontmatterFromTool(args.frontmatter)
        const content = Object.keys(fields).length === 0 ? text(args.content) : setFrontmatterFields(text(args.content), fields)
        const created = createNote(settings, path, content)
        return { response: { path: created.path, mtime: created.mtime }, detail: created.path }
      }
      case 'modify_note': {
        const note = readNote(settings, text(args.path))
        if (!['append', 'replace_section', 'patch'].includes(operation)) {
          throw new Error('operation must be append, replace_section, or patch')
        }
        const split = splitFrontmatter(note.content)
        const body = split.body
        const nextBody = operation === 'append'
          ? appendBlock(body, text(args.content))
          : operation === 'replace_section'
            ? replaceSection(body, text(args.targetHeading), text(args.content))
            : text(args.content)
        const nextContent = split.has ? `---\n${split.frontmatter}\n---\n${nextBody}` : nextBody
        if (nextContent === note.content) return { response: { path: note.path, changed: false }, detail: `${operation} ${note.path}` }
        const backup = copyToHistory(settings, note.path, `voice-${operation}`)
        const saved = writeNote(settings, note.path, nextContent, note.mtime)
        return { response: { path: saved.path, mtime: saved.mtime, backup, changed: true }, detail: `${operation} ${saved.path}` }
      }
      case 'create_folder': {
        const path = text(args.path).trim()
        if (path === '') throw new Error('path is required')
        const folder = createFolder(settings, path)
        return { response: folder, detail: `Created folder ${folder.path}` }
      }
      case 'rename_path': {
        const from = text(args.from).trim()
        const to = text(args.to).trim()
        if (from === '' || to === '') throw new Error('from and to are required')
        const result = renameEntry(settings, from, to, args.updateBacklinks === true)
        const links = result.updated > 0 ? `, updated ${result.updated} links` : ''
        return { response: result, detail: `Moved ${from} to ${result.path}${links}` }
      }
      case 'delete_path': {
        const path = text(args.path).trim()
        if (path === '') throw new Error('path is required')
        const removed = moveToTrash(settings, path)
        return { response: { path, trash: removed.path }, detail: `Moved ${path} to trash` }
      }
      case 'create_practice_form': {
        const rawPath = text(args.sourceNotePath).trim()
        if (rawPath === '') throw new Error('sourceNotePath is required')
        const source = /\.(md|markdown)$/i.test(rawPath) ? rawPath : `${rawPath}.md`
        const form = createPracticeForm(settings, source)
        return {
          response: form,
          detail: `${form.created ? 'Created' : 'Found'} ${form.path}, ${form.added} new ledger items`,
        }
      }
      case 'log_attempt': {
        if (typeof args.success !== 'boolean') throw new Error('success must be a boolean')
        const result = applyAttempt(text(args.itemId), text(args.mode), args.success, text(args.correctionNote))
        return { response: result, detail: `${String(result.item)}: ${String(result.previousStage)} to ${String(result.stage)}` }
      }
      default:
        throw new Error(`Unknown tool: ${name}`)
    }
  }

  const coachSystem = (activeNotePath: string, activeSelection: string, mode: string): string => {
    const kai = kaiSettings(settings)
    let ledger = ''
    try {
      ledger = readLedger(settings)
        .slice(0, 40)
        .map(entry => `${entry.id} | ${entry.item} | ${entry.stage}`)
        .join('\n')
    } catch {
      ledger = ''
    }
    let active = ''
    if (activeNotePath !== '') {
      try {
        const note = readNote(settings, activeNotePath)
        active = note.content.length > 6000 ? `${note.content.slice(0, 6000)}\n...(truncated)` : note.content
      } catch {
        active = ''
      }
    }
    return [
      'You are Mr. Kai, a voice-first language coach, vault assistant, and second brain inside a local Markdown knowledge base.',
      `Target language: ${kai.language}. Helper language: ${kai.helperLanguage}.`,
      'Detect the language of the user message. In conversation, research, and note capture, reply in that same language (Vietnamese or English). In practice turns, reply in the target language and use the helper language for a short explanation when needed.',
      'Keep replies short and speakable. Avoid tables, headings, code fences, and long lists.',
      'Use vault tools for every write. Say a change worked only after its tool returned success.',
      'You cannot browse the web. For research questions, search and read the vault and cite notes with [[wikilinks]]. Do not invent sources.',
      'When the user asks to capture, save, or remember speech or an idea, create a Markdown note under Inbox/ unless they name another path. Preserve their words, add a short structure, and link the active note when relevant.',
      'Use create_folder and rename_path when asked to organize files. Call delete_path only when the user explicitly asks to delete; it moves the item to trash.',
      'When the learner reviews a target item, call log_attempt with mode review and success true.',
      'After a passed controlled drill use mode drill; when an item is used accurately and spontaneously in conversation use mode conversation; after spaced re-use use mode spaced.',
      'A failed attempt may still be logged with success false and a short correctionNote.',
      mode === 'practice'
        ? 'This is a practice turn. Judge the learner answer, give one correction, and name the next step.'
        : 'This is a conversation turn. Help with notes, research, capture, or language use.',
      activeNotePath === '' ? 'No note is open.' : `Active note: ${activeNotePath}`,
      active === '' ? '' : `Active note content:\n${active}`,
      activeSelection === '' ? '' : `Active selection:\n${activeSelection.slice(0, 6000)}`,
      ledger === '' ? 'Deployment ledger is empty.' : `Deployment items (id | item | stage):\n${ledger}`,
    ].filter(line => line !== '').join('\n')
  }

  const runCoach = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const transcript = text(body.transcript).trim().slice(0, MAX_KAI_COACH_CHARS)
    if (transcript === '') throw new Error('The transcript is empty')
    const config = kaiConfig(settings)
    if (config.geminiKey === '') throw new Error('Gemini API key is not configured')
    const activeNotePath = text(body.activeNotePath)
    const selection = text(body.activeSelection)
    const mode = text(body.mode) === 'practice' ? 'practice' : 'conversation'
    const history = Array.isArray(body.history) ? body.history.slice(-12) : []
    const messages: GeminiContent[] = []
    for (const item of history) {
      if (typeof item !== 'object' || item === null) continue
      const entry = item as Record<string, unknown>
      const role = entry.role === 'assistant' ? 'model' : 'user'
      const value = text(entry.text).trim().slice(0, 2000)
      if (value !== '') messages.push({ role, parts: [{ text: value }] })
    }
    const userText = mode === 'practice' && selection !== ''
      ? `Practice prompt: ${selection}\n\nLearner answer: ${transcript}`
      : transcript
    messages.push({ role: 'user', parts: [{ text: userText }] })
    const system = coachSystem(activeNotePath, selection, mode)
    const actions: Array<{ name: string; ok: boolean; detail: string }> = []
    let reply = ''
    let rounds = 0
    while (rounds < 8) {
      rounds += 1
      const result = await geminiGenerate(config, messages, system)
      if (result.calls.length === 0) {
        reply = result.text.trim()
        break
      }
      messages.push({ role: 'model', parts: result.parts })
      const responses: GeminiPart[] = []
      for (const call of result.calls) {
        try {
          const executed = executeKaiTool(call.name, call.args)
          actions.push({ name: call.name, ok: true, detail: executed.detail })
          responses.push({ functionResponse: { name: call.name, response: { ok: true, ...executed.response } } })
        } catch (error) {
          actions.push({ name: call.name, ok: false, detail: message(error) })
          responses.push({ functionResponse: { name: call.name, response: { ok: false, error: message(error) } } })
        }
      }
      messages.push({ role: 'user', parts: responses })
    }
    if (reply === '') reply = 'I made the vault change, but I need another question to finish the explanation.'
    const credits: Array<{ id: string; item: string; stage: string }> = []
    if (mode !== 'practice') {
      const lower = transcript.toLocaleLowerCase()
      for (const entry of readLedger(settings)) {
        if (entry.stage !== 'rehearsed') continue
        const term = entry.item.toLocaleLowerCase()
        if (term.length < 4 || term.includes('[') || !lower.includes(term)) continue
        try {
          const updated = applyAttempt(entry.id, 'conversation', true, 'Used in live conversation')
          credits.push({ id: entry.id, item: entry.item, stage: String(updated.stage) })
        } catch {
          // A ledger write must not discard a spoken reply.
        }
      }
    }
    return { reply, actions, credits, mode }
  }

  const runTranscribe = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const audio = text(body.audioBase64)
    if (audio === '') throw new Error('audioBase64 is required')
    const mime = text(body.mimeType) || 'audio/webm'
    if (!mime.startsWith('audio/')) throw new Error('Only audio recordings are accepted')
    const buffer = Buffer.from(audio, 'base64')
    if (buffer.length === 0) throw new Error('The recording is empty')
    if (buffer.length > MAX_KAI_AUDIO_BYTES) throw new Error('The recording is too long')
    const requestedLanguage = text(body.language)
    const language = requestedLanguage === 'vi' || requestedLanguage === 'en' ? requestedLanguage : ''
    const config = kaiConfig(settings)
    const canUseBuiltin = speechToText !== null && mime === 'audio/wav'
    if (localAsr.installed() && mime === 'audio/wav') {
      try {
        const value = await localAsr.transcribe(audio, language)
        if (value !== '' || (config.sttUrl === '' && !canUseBuiltin)) return { text: value }
      } catch (failure) {
        if (config.sttUrl === '' && !canUseBuiltin) throw failure
      }
    }
    if (config.sttUrl !== '') {
      try {
        const value = await transcribeAudio(config, audio, mime, language)
        if (value !== '' || !canUseBuiltin) return { text: value }
      } catch (failure) {
        if (!canUseBuiltin) throw failure
      }
    }
    if (canUseBuiltin && speechToText !== null) {
      const spec = speechToText.resolve({ audio: new Uint8Array(buffer), language: language === '' ? 'auto' : language })
      const result = await speechToText.transcribe(spec, new AbortController().signal)
      return { text: result.text }
    }
    throw new Error('Transcription is unavailable.')
  }

  const runSpeak = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const input = text(body.text).trim().slice(0, MAX_KAI_SPEAK_CHARS)
    if (input === '') return { segments: [] }
    const config = kaiConfig(settings)
    const builtin = localTts.installed()
    if (!builtin && config.kokoroUrl === '' && config.vieneuUrl === '') {
      throw new Error('No TTS engine is available. Install built-in TTS in Setup.')
    }
    const result: Array<Record<string, unknown>> = []
    const builtinFailed = new Set<'kokoro' | 'vieneu'>()
    const forcedEngine = body.engine === 'kokoro' || body.engine === 'vieneu' ? body.engine : null
    for (const segment of speechSegments(input).slice(0, 30)) {
      const requested = forcedEngine ?? segment.engine
      let audio: { audioBase64: string; mimeType: string; engine: 'kokoro' | 'vieneu' } | null = null
      let error: unknown = null
      if (builtin && !builtinFailed.has(requested)) {
        try {
          audio = await localTts.speak(
            requested,
            segment.text,
            requested === 'kokoro' ? config.kokoroVoice : config.vieneuVoice,
            config.language,
          )
        } catch (failure) {
          error = failure
          builtinFailed.add(requested)
        }
      }
      if (audio === null) {
        const urlFor = (engine: 'kokoro' | 'vieneu'): string => engine === 'kokoro' ? config.kokoroUrl : config.vieneuUrl
        let externalEngine = requested
        if (urlFor(externalEngine) === '') {
          const other = externalEngine === 'kokoro' ? 'vieneu' : 'kokoro'
          if (urlFor(other) !== '') externalEngine = other
        }
        if (urlFor(externalEngine) !== '') {
          try {
            audio = await synthesize(config, segment.text, externalEngine)
          } catch (failure) {
            error = failure
          }
        }
      }
      if (audio === null) {
        result.push({ text: segment.text, engine: requested, error: message(error ?? new Error('No TTS engine is available')) })
      } else {
        result.push({ text: segment.text, engine: audio.engine, audioBase64: audio.audioBase64, mimeType: audio.mimeType })
      }
    }
    return { segments: result }
  }

  const updateSyncState = (patch: Partial<KaiSyncState>): void => {
    Object.assign(syncState, patch)
  }

  const syncVaultToNotebook = async (force: boolean): Promise<Record<string, unknown>> => {
    if (!notebookReady(settings)) throw new Error('Gemini Notebook endpoint and notebook id are not configured')
    if (syncState.busy) return { synced: 0, skipped: 0, failed: 0, failures: [], sync: { ...syncState } }
    updateSyncState({ busy: true, error: '' })
    const config = kaiConfig(settings)
    const kai = kaiSettings(settings)
    let synced = 0
    let skipped = 0
    let failed = 0
    const failures: Array<{ path: string; error: string }> = []
    try {
      const files = flattenTree(listTree(settings))
      for (const file of files.slice(0, MAX_SEARCH_FILES)) {
        if (file.size > MAX_FILE_BYTES) continue
        const content = readNote(settings, file.path).content
        const frontmatter = parseFrontmatter(content)
        const inFolder = kai.syncFolders.some(folder => file.path === folder || file.path.startsWith(`${folder}/`))
        const tagged = frontmatter.notebook_sync === true || frontmatter.notebook_sync === 'true'
        if (!inFolder && !tagged) continue
        const body = bodyOf(content)
        const hash = sha256(body)
        const previousHash = typeof frontmatter.content_sha256 === 'string' ? frontmatter.content_sha256 : ''
        const previousSource = typeof frontmatter.notebook_source_id === 'string' ? frontmatter.notebook_source_id : ''
        if (!force && previousHash === hash && previousSource !== '') {
          skipped += 1
          continue
        }
        const notebookId = typeof frontmatter.notebook_id === 'string' && frontmatter.notebook_id !== ''
          ? frontmatter.notebook_id
          : config.notebookId
        const title = typeof frontmatter.title === 'string' && frontmatter.title.trim() !== ''
          ? frontmatter.title.trim()
          : noteStem(file.path)
        try {
          const added = await notebookAddSource({ ...config, notebookId }, { kind: 'text', title, content: body })
          if (added.sourceId === '') throw new Error('Gemini Notebook returned no source id')
          updateNoteFrontmatter(settings, file.path, {
            notebook_id: notebookId,
            notebook_source_id: added.sourceId,
            sync_status: 'synced',
            content_sha256: hash,
            last_synced_at: new Date().toISOString(),
          })
          synced += 1
        } catch (error) {
          failed += 1
          failures.push({ path: file.path, error: message(error) })
        }
      }
    } finally {
      updateSyncState({
        busy: false,
        lastAt: new Date().toISOString(),
        synced,
        skipped,
        failed,
        error: failures.length === 0 ? '' : failures.slice(0, 3).map(entry => `${entry.path}: ${entry.error}`).join('; '),
      })
    }
    return { synced, skipped, failed, failures, sync: { ...syncState } }
  }

  const processIngest = async (initial: KaiJob, meta: { stubPath: string; source: NotebookSource; sourceType: string }): Promise<void> => {
    let job = initial
    const updateJob = (patch: Partial<KaiJob>): void => {
      job = { ...job, ...patch, updatedAt: new Date().toISOString() }
      putJob(job)
    }
    const config = kaiConfig(settings)
    try {
      updateJob({ status: 'processing', step: 'Uploading to Gemini Notebook' })
      const added = await notebookAddSource(config, meta.source)
      if (added.sourceId === '') throw new Error('Gemini Notebook returned no source id')
      updateJob({ step: 'Extracting structured notes' })
      const generated = await notebookGenerate(config, [
        'Turn this source into a clean Markdown study note for a local Obsidian-style vault.',
        'Return only Markdown, with no YAML frontmatter.',
        'Use this structure:',
        '# <short title>',
        '## Key Takeaways & Cited Quotes',
        '- <takeaway with page, timestamp, or citation when available>',
        '## Target Vocabulary & Deployment Frames',
        '- **term** (`part of speech`) - <short translation in the helper language>',
        '## Suggested Practice',
        '- <one speaking or writing prompt>',
        'Do not invent facts. Keep the title short. The helper language is ' + kaiSettings(settings).helperLanguage + '.',
      ].join('\n'), [added.sourceId])
      const markdown = `${bodyOf(generated).trim()}\n`
      const title = generatedNoteTitle(markdown, job.title)
      const notePath = uniqueFileIn(settings, NOTES_DIR, slugify(title), '.md')
      const now = new Date().toISOString()
      const frontmatter = {
        id: `note_${randomUUID()}`,
        title,
        language: kaiSettings(settings).language,
        helper_language: kaiSettings(settings).helperLanguage,
        source_type: job.kind,
        source_uri: job.sourceUri,
        notebook_id: config.notebookId,
        notebook_source_id: added.sourceId,
        sync_status: 'ready',
        content_sha256: sha256(markdown),
        last_synced_at: now,
        tags: ['language-source', `${kaiSettings(settings).language}-${kaiSettings(settings).helperLanguage}`],
      }
      createNote(settings, notePath, setFrontmatterFields(markdown, frontmatter))
      updateJob({ step: 'Building Practice Form' })
      const form = createPracticeForm(settings, notePath)
      try {
        updateNoteFrontmatter(settings, meta.stubPath, {
          sync_status: 'ready',
          ingested_note: `[[${noteStem(notePath)}]]`,
          updated_at: now,
        })
      } catch {
        // The finished note is the deliverable; the stub is only a marker.
      }
      updateJob({
        status: 'ready',
        step: 'Ready',
        notePath,
        practiceFormPath: form.path,
      })
    } catch (error) {
      updateJob({ status: 'failed', step: 'Failed', error: message(error) })
      try {
        updateNoteFrontmatter(settings, meta.stubPath, { sync_status: 'error', updated_at: new Date().toISOString() })
      } catch {
        // The job error is already visible.
      }
    }
  }

  const startIngest = (body: Record<string, unknown>): { job: KaiJob } => {
    if (!notebookReady(settings)) throw new Error('Gemini Notebook endpoint and notebook id are not configured')
    const kind = text(body.kind)
    if (kind !== 'pdf' && kind !== 'image' && kind !== 'youtube') throw new Error('kind must be pdf, image, or youtube')
    let source: NotebookSource
    let sourceUri = ''
    let title = ''
    let fileExtension = ''
    if (kind === 'youtube') {
      const url = text(body.url).trim()
      if (!isYouTubeUrl(url)) throw new Error('Enter a valid YouTube URL')
      title = youtubeTitle(url)
      sourceUri = url
      source = { kind: 'url', title, url }
    } else {
      const name = text(body.name)
      const data = text(body.dataBase64)
      fileExtension = extname(name).toLowerCase()
      const mimeType = KAI_FILE_TYPES.get(fileExtension)
      if (mimeType === undefined) throw new Error('Only PDF and png, jpeg, gif, webp, or avif images are accepted')
      if (kind === 'pdf' && fileExtension !== '.pdf') throw new Error('PDF sources must use the .pdf extension')
      if (kind === 'image' && fileExtension === '.pdf') throw new Error('Image sources must use an image extension')
      const buffer = Buffer.from(data, 'base64')
      if (buffer.length === 0) throw new Error('The file is empty')
      if (buffer.length > MAX_KAI_AUDIO_BYTES) throw new Error('The file is larger than 16 MB')
      const staged = uniqueFileIn(settings, INBOX_DIR, name, fileExtension)
      const target = insideVault(vaultRoot(settings), staged, 'create')
      mkdirSync(dirname(target.path), { recursive: true })
      writeFileSync(target.path, buffer)
      sourceUri = staged
      title = noteStem(name) || 'Source'
      source = { kind: 'file', title, fileName: safeFileName(name), mimeType, dataBase64: data }
    }
    const stubPath = uniqueFileIn(settings, INBOX_DIR, slugify(title), '.md')
    const createdAt = new Date().toISOString()
    const id = `ingest_${randomUUID().slice(0, 8)}`
    createNote(settings, stubPath, setFrontmatterFields([
      `# ${title}`,
      '',
      'Source is staged for Gemini Notebook ingestion.',
      '',
    ].join('\n'), {
      id,
      title,
      source_type: kind,
      source_uri: sourceUri,
      sync_status: 'processing',
      created_at: createdAt,
    }))
    const job: KaiJob = {
      id,
      title,
      kind,
      sourceUri,
      status: 'processing',
      step: 'Queued',
      notePath: '',
      practiceFormPath: '',
      error: '',
      createdAt,
      updatedAt: createdAt,
    }
    putJob(job)
    const meta = { stubPath, source, sourceType: kind }
    void processIngest(job, meta)
    return { job }
  }

  const pullFromNotebook = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    if (!notebookReady(settings)) throw new Error('Gemini Notebook endpoint and notebook id are not configured')
    const config = kaiConfig(settings)
    const prompt = text(body.prompt).trim() || [
      'Create a study guide from this notebook as clean Markdown.',
      'Include a short title, key ideas, cited quotes, a target vocabulary section in the learner language, and review questions.',
      `Target language: ${kaiSettings(settings).language}. Helper language: ${kaiSettings(settings).helperLanguage}.`,
      'Return only Markdown, with no YAML frontmatter.',
    ].join('\n')
    const generated = await notebookGenerate(config, prompt)
    const markdown = `${bodyOf(generated).trim()}\n`
    const title = generatedNoteTitle(markdown, text(body.title).trim() || `Notebook study guide ${new Date().toISOString().slice(0, 10)}`)
    const notePath = uniqueFileIn(settings, NOTES_DIR, slugify(title), '.md')
    const now = new Date().toISOString()
    createNote(settings, notePath, setFrontmatterFields(markdown, {
      id: `note_${randomUUID()}`,
      title,
      language: kaiSettings(settings).language,
      helper_language: kaiSettings(settings).helperLanguage,
      source_type: 'notebook',
      notebook_id: config.notebookId,
      sync_status: 'ready',
      content_sha256: sha256(markdown),
      last_synced_at: now,
      tags: ['notebook', 'study-guide'],
    }))
    const form = createPracticeForm(settings, notePath)
    return { notePath, practiceFormPath: form.path, items: form.items }
  }

  const autoSetupKai = async (): Promise<Record<string, unknown>> => {
    const envScan = scanKaiEnv(readKaiEnvironment())
    const current = kaiSettings(settings)
    const merged: KaiSettings = { ...current }
    const applied: Array<{ field: string; source: string }> = []
    const allowed = new Set(['geminiKey', 'geminiModel', 'geminiBaseUrl'])
    for (const entry of envScan.found) {
      if (!allowed.has(entry.field)) continue
      const value = (envScan.patch as Record<string, unknown>)[entry.field]
      if (value === undefined) continue
      const before = (merged as unknown as Record<string, unknown>)[entry.field]
      if (JSON.stringify(before) === JSON.stringify(value)) continue
      ;(merged as unknown as Record<string, unknown>)[entry.field] = value
      applied.push({ field: entry.field, source: entry.source })
    }
    if (applied.length > 0) updateSettings({ kai: merged })
    return {
      settings: kaiSettingsView(settings),
      applied,
      missing: kaiAutoMissing(kaiSettings(settings)),
    }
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
          ...(body.kai === undefined ? {} : { kai: normalizeKai(body.kai, kaiSettings(settings)) }),
        })
        return {
          settings: {
            dailyDir: settings.dailyDir,
            dailyTemplate: settings.dailyTemplate,
            dirIcons: settings.dirIcons,
            kai: kaiSettingsView(settings),
          },
          recentVaults: settings.recentVaults,
        }
      case 'kaiCoach':
        return runCoach(body)
      case 'kaiTranscribe':
        return runTranscribe(body)
      case 'kaiSpeak':
        return runSpeak(body)
      case 'kaiPractice': {
        const rawPath = text(body.sourceNotePath).trim()
        if (rawPath === '') throw new Error('sourceNotePath is required')
        return createPracticeForm(settings, /\.(md|markdown)$/i.test(rawPath) ? rawPath : `${rawPath}.md`)
      }
      case 'kaiPracticeGet': {
        const path = text(body.path).trim()
        if (path === '') throw new Error('path is required')
        const note = readNote(settings, path)
        const frontmatter = parseFrontmatter(note.content)
        const items = Array.isArray(frontmatter.target_items) ? frontmatter.target_items : []
        const prompts = parsePracticeForm(note.content).map((prompt, index, all) => {
          const lower = prompt.text.toLocaleLowerCase()
          const matched = items.find(item => lower.includes(item.toLocaleLowerCase()))
          if (matched !== undefined) return { ...prompt, item: matched }
          if (/cloze/i.test(prompt.section) && items.length > 0) {
            const before = all.slice(0, index).filter(entry => entry.section === prompt.section).length
            return { ...prompt, item: items[before % items.length] }
          }
          return prompt
        })
        return { path: note.path, prompts, items }
      }
      case 'kaiAttempt':
        return applyAttempt(text(body.itemId), text(body.mode), body.success === true, text(body.correctionNote))
      case 'kaiIngest':
        return startIngest(body)
      case 'kaiSync':
        return syncVaultToNotebook(body.force === true)
      case 'kaiPull':
        return pullFromNotebook(body)
      case 'kaiAutoSetup':
        return autoSetupKai()
      case 'kaiTtsInstall':
        await localTts.install()
        return { builtinTts: builtinTtsState() }
      case 'kaiTtsPrepare': {
        const engine = text(body.engine)
        if (engine !== 'kokoro' && engine !== 'vieneu') throw new Error('engine must be kokoro or vieneu')
        await localTts.prepare(engine)
        return { builtinTts: builtinTtsState() }
      }
      case 'kaiTtsRemove': {
        const engine = text(body.engine)
        if (engine !== 'kokoro' && engine !== 'vieneu') throw new Error('engine must be kokoro or vieneu')
        localTts.remove(engine)
        return { builtinTts: builtinTtsState() }
      }
      case 'kaiAsrInstall':
        return { builtinAsr: await localAsr.install() }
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
    path: '/dsh-kb/kai/state',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed' })
        return
      }
      sendJson(response, 200, kaiState())
    },
  }), 'knowledge base: Kai state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-kb/kai/act',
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
        const body = await readJson(request, MAX_KAI_INGEST_BYTES)
        sendJson(response, 200, { ok: true, ...(await act(body) as object) })
      } catch (error) {
        sendJson(response, 400, { error: message(error) })
      }
    },
  }), 'knowledge base: Kai action route')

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

  ctx.effect(() => {
    const timer = setInterval(() => {
      if (settings.vault === '' || !notebookReady(settings) || syncState.busy) return
      const minutes = kaiSettings(settings).syncIntervalMinutes
      if (minutes <= 0) return
      const last = syncState.lastAt === '' ? 0 : Date.parse(syncState.lastAt)
      if (Number.isFinite(last) && Date.now() - last < minutes * 60_000) return
      void syncVaultToNotebook(false).catch(error => {
        updateSyncState({ error: message(error), lastAt: new Date().toISOString() })
      })
    }, 60_000)
    return () => clearInterval(timer)
  }, 'knowledge base: notebook sync watcher')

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
