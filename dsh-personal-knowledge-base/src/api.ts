export interface TreeFile {
  type: 'file'
  name: string
  path: string
  mtime: number
  size: number
}

export interface TreeDir {
  type: 'dir'
  name: string
  path: string
  children: Array<TreeDir | TreeFile>
}

export type TreeNode = TreeDir | TreeFile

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

export interface KbSettings {
  dailyDir: string
  dailyTemplate: string
  /** Absolute folder path to Tabler icon name. */
  dirIcons: Record<string, string>
  kai?: KaiSettingsView
}

export interface KbState {
  configured: boolean
  vault: string
  name: string
  tree: TreeNode[]
  settings: KbSettings
  recentVaults: string[]
  error: string
}

export interface NoteData {
  path: string
  content: string
  mtime: number
  size: number
}

export interface SearchHit {
  path: string
  title: string
  excerpt: string
  matches: number
}

export interface Backlink {
  path: string
  title: string
  excerpt: string
}

export interface TrashEntry {
  trash: string
  original: string
  deletedAt: string
}

export interface TagInfo {
  tag: string
  count: number
  paths: string[]
}

export interface BrokenLink {
  from: string
  target: string
  line: number
  kind: 'wiki' | 'markdown'
}

export interface OrphanNote {
  path: string
  title: string
}

export type KaiDeploymentStage = 'captured' | 'primed' | 'rehearsed' | 'deployed' | 'consolidated'

export interface KaiDeploymentItem {
  id: string
  item: string
  stage: KaiDeploymentStage
  source: string
  attempts: number
  updatedAt: string
  note: string
}

export interface KaiJob {
  id: string
  title: string
  kind: 'pdf' | 'image' | 'youtube'
  sourceUri: string
  status: 'processing' | 'ready' | 'failed'
  step: string
  notePath: string
  practiceFormPath: string
  error: string
  createdAt: string
  updatedAt: string
}

export interface KaiSyncState {
  busy: boolean
  lastAt: string
  synced: number
  skipped: number
  failed: number
  error: string
  configured: boolean
  folders: string[]
  intervalMinutes: number
}

export interface KaiBuiltinTtsStatus {
  installed: boolean
  installing: boolean
  error: string
  kokoroReady: boolean
  vieneuReady: boolean
}

export interface KaiBuiltinAsrStatus {
  installed: boolean
  installing: boolean
  error: string
}

export interface KaiState {
  ready: {
    gemini: boolean
    stt: boolean
    sttProvider: 'builtin' | 'cohere' | 'dsh' | 'none'
    ttsKokoro: boolean
    ttsVieneu: boolean
    notebook: boolean
  }
  builtinTts: KaiBuiltinTtsStatus
  builtinAsr: KaiBuiltinAsrStatus
  language: string
  helperLanguage: string
  deployment: KaiDeploymentItem[]
  practiceForms: Array<{ path: string; title: string }>
  jobs: KaiJob[]
  sync: KaiSyncState
}

export interface KaiToolAction {
  name: string
  ok: boolean
  detail: string
}

export interface KaiCoachResult {
  reply: string
  actions: KaiToolAction[]
  credits: Array<{ id: string; item: string; stage: string }>
  mode: string
}

export interface KaiSpeechSegment {
  text: string
  engine: 'kokoro' | 'vieneu'
  audioBase64?: string
  mimeType?: string
  error?: string
}

export interface KaiPracticePrompt {
  section: string
  text: string
  item?: string
}

export interface KaiPracticeData {
  path: string
  prompts: KaiPracticePrompt[]
  items: string[]
}

export interface KaiPracticeResult {
  path: string
  items: string[]
  created: boolean
  added: number
  sourcePath: string
}

export interface KaiPullResult {
  notePath: string
  practiceFormPath: string
  items: string[]
}

export interface KaiIngestResult {
  job: KaiJob
}

export interface KaiAutoSetupApplied {
  field: string
  source: string
}

export interface KaiAutoSetupResult {
  settings: KaiSettingsView
  applied: KaiAutoSetupApplied[]
  missing: string[]
}

export class ApiError extends Error {
  readonly status: number
  readonly current: string | null
  readonly mtime: number | null

  constructor(message: string, status: number, current: string | null = null, mtime: number | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.current = current
    this.mtime = mtime
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...init,
  })
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // An empty or non-JSON response still reports the HTTP failure below.
  }
  if (!response.ok) {
    const body = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {}
    throw new ApiError(
      typeof body.error === 'string' ? body.error : `Request failed (${response.status})`,
      response.status,
      typeof body.current === 'string' ? body.current : null,
      typeof body.mtime === 'number' ? body.mtime : null,
    )
  }
  return payload as T
}

export function getState(): Promise<KbState> {
  return request<KbState>('/dsh-kb/state')
}

export function getNote(path: string): Promise<NoteData> {
  return request<NoteData>(`/dsh-kb/note?path=${encodeURIComponent(path)}`)
}

export function getOrphans(): Promise<OrphanNote[]> {
  return request<{ notes: OrphanNote[] }>('/dsh-kb/orphans').then(payload => payload.notes)
}

export function getBrokenLinks(): Promise<BrokenLink[]> {
  return request<{ links: BrokenLink[] }>('/dsh-kb/links/broken').then(payload => payload.links)
}

export function getTags(): Promise<TagInfo[]> {
  return request<{ tags: TagInfo[] }>('/dsh-kb/tags').then(payload => payload.tags)
}

export function getTrash(): Promise<TrashEntry[]> {
  return request<{ entries: TrashEntry[] }>('/dsh-kb/trash').then(payload => payload.entries)
}

export function restoreTrash(trash: string): Promise<{ path: string }> {
  return act({ op: 'trashRestore', trash })
}

export function purgeTrash(trash: string): Promise<{ removed: string }> {
  return act({ op: 'trashDelete', trash })
}

export function getBacklinks(path: string, signal?: AbortSignal): Promise<Backlink[]> {
  return request<{ backlinks: Backlink[] }>(`/dsh-kb/links?path=${encodeURIComponent(path)}`, { signal })
    .then(payload => payload.backlinks)
}

export function searchNotes(query: string, signal?: AbortSignal): Promise<SearchHit[]> {
  return request<{ hits: SearchHit[] }>(`/dsh-kb/search?q=${encodeURIComponent(query)}`, { signal })
    .then(payload => payload.hits)
}

function act<T>(body: Record<string, unknown>): Promise<T> {
  return request<T>('/dsh-kb/act', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-dsh-kb': '1',
    },
    body: JSON.stringify(body),
  })
}

export function uploadImage(notePath: string, name: string, data: string): Promise<{ path: string }> {
  return request<{ path: string }>('/dsh-kb/upload', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-dsh-kb': '1',
    },
    body: JSON.stringify({ notePath, name, data }),
  })
}

export function saveNote(path: string, content: string, expectedMtime: number | null): Promise<{ path: string; mtime: number }> {
  return act({ op: 'save', path, content, expectedMtime })
}

export function overwriteNote(path: string, content: string, expectedMtime: number): Promise<{ path: string; mtime: number; backup: string }> {
  return act({ op: 'overwrite', path, content, expectedMtime })
}

export function createNote(path: string, content: string): Promise<{ path: string; mtime: number }> {
  return act({ op: 'create', path, content })
}

export function createFolder(path: string): Promise<{ path: string }> {
  return act({ op: 'mkdir', path })
}

export function renameEntry(from: string, to: string, updateLinks = false): Promise<{ path: string; updated: number; warning: string }> {
  return act({ op: 'rename', from, to, updateLinks })
}

export function removeEntry(path: string): Promise<{ path: string }> {
  return act({ op: 'delete', path })
}

export function setVault(path: string): Promise<{ vault: string }> {
  return act({ op: 'setVault', path })
}

export interface KaiSettingsPatch extends Partial<KaiSettingsView> {
  geminiKey?: string
  sttKey?: string
  notebookKey?: string
}

export type KbSettingsPatch = Partial<Omit<KbSettings, 'kai'>> & { kai?: KaiSettingsPatch }

export function updateSettings(patch: KbSettingsPatch): Promise<{ settings: KbSettings }> {
  return act({ op: 'updateSettings', ...patch })
}

function kaiAct<T>(body: Record<string, unknown>): Promise<T> {
  return request<T>('/dsh-kb/kai/act', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-dsh-kb': '1',
    },
    body: JSON.stringify(body),
  })
}

export function getKaiState(): Promise<KaiState> {
  return request<KaiState>('/dsh-kb/kai/state')
}

export function kaiTranscribe(audioBase64: string, mimeType: string, language?: string): Promise<{ text: string }> {
  return kaiAct({ op: 'kaiTranscribe', audioBase64, mimeType, ...(language === undefined ? {} : { language }) })
}

export function kaiCoach(input: {
  transcript: string
  activeNotePath: string
  activeSelection: string
  mode: 'conversation' | 'practice'
  history: Array<{ role: 'user' | 'assistant'; text: string }>
}): Promise<KaiCoachResult> {
  return kaiAct({ op: 'kaiCoach', ...input })
}

export function kaiSpeak(text: string, engine?: 'kokoro' | 'vieneu'): Promise<{ segments: KaiSpeechSegment[] }> {
  return kaiAct({ op: 'kaiSpeak', text, ...(engine === undefined ? {} : { engine }) })
}

export function kaiPractice(sourceNotePath: string): Promise<KaiPracticeResult> {
  return kaiAct({ op: 'kaiPractice', sourceNotePath })
}

export function kaiPracticeGet(path: string): Promise<KaiPracticeData> {
  return kaiAct({ op: 'kaiPracticeGet', path })
}

export function kaiAttempt(input: { itemId: string; mode: string; success: boolean; correctionNote?: string }): Promise<unknown> {
  return kaiAct({ op: 'kaiAttempt', ...input })
}

export function kaiSync(force = false): Promise<{ synced: number; skipped: number; failed: number; failures: Array<{ path: string; error: string }> }> {
  return kaiAct({ op: 'kaiSync', force })
}

export function kaiPull(prompt?: string): Promise<KaiPullResult> {
  return kaiAct({ op: 'kaiPull', ...(prompt === undefined ? {} : { prompt }) })
}

export function kaiIngest(input: { kind: 'pdf' | 'image' | 'youtube'; title?: string; name?: string; dataBase64?: string; url?: string }): Promise<KaiIngestResult> {
  return kaiAct({ op: 'kaiIngest', ...input })
}

export function kaiAutoSetup(): Promise<KaiAutoSetupResult> {
  return kaiAct({ op: 'kaiAutoSetup' })
}

export function kaiTtsInstall(): Promise<{ builtinTts: KaiBuiltinTtsStatus }> {
  return kaiAct({ op: 'kaiTtsInstall' })
}

export function kaiTtsPrepare(engine: 'kokoro' | 'vieneu'): Promise<{ builtinTts: KaiBuiltinTtsStatus }> {
  return kaiAct({ op: 'kaiTtsPrepare', engine })
}

export function kaiTtsRemove(engine: 'kokoro' | 'vieneu'): Promise<{ builtinTts: KaiBuiltinTtsStatus }> {
  return kaiAct({ op: 'kaiTtsRemove', engine })
}

export function kaiAsrInstall(): Promise<{ builtinAsr: KaiBuiltinAsrStatus }> {
  return kaiAct({ op: 'kaiAsrInstall' })
}

export function noteTitle(path: string): string {
  const name = path.split('/').pop() ?? path
  return name.replace(/\.(md|markdown)$/i, '')
}

export function noteDir(path: string): string {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

export function joinPath(dir: string, name: string): string {
  return dir === '' ? name : `${dir}/${name}`
}

export function withExtension(name: string): string {
  const trimmed = name.trim()
  if (trimmed === '') return ''
  return /\.(md|markdown)$/i.test(trimmed) ? trimmed : `${trimmed}.md`
}

export function localDate(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function flattenFiles(tree: TreeNode[]): TreeFile[] {
  const files: TreeFile[] = []
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.type === 'file') files.push(node)
      else walk(node.children)
    }
  }
  walk(tree)
  return files
}
