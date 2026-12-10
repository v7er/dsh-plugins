/**
 * dsh-enhance Host half: owns ttyd processes and exposes them to the browser
 * through one same-origin route. The browser half only renders iframes.
 */
import { spawn, execFile, execFileSync } from 'node:child_process'
import { createServer, connect } from 'node:net'
import { createServer as createHttpServer, request } from 'node:http'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, watch, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { parseNameStatusZ, parseNumstatZ, parseRefs, parseStatusEntries, safeJoin, withinRoot, type GitRefName } from './git-tree.ts'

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

function findCommand(candidates: string[]): string | undefined {
  for (const candidate of candidates) {
    if (candidate.includes('/') && existsSync(candidate)) return candidate
  }
  for (const name of candidates) {
    if (name.includes('/')) continue
    try {
      const found = execFileSync('which', [name], { encoding: 'utf8' }).trim()
      if (found !== '') return found
    } catch {
      // not on PATH
    }
  }
  return undefined
}

function appExists(app: string): boolean {
  return existsSync(`/Applications/${app}.app`) || existsSync(`/System/Applications/${app}.app`)
}

interface EditorDef {
  id: string
  type: 'ttyd' | 'web' | 'novnc' | 'native'
  label: string
  command?: string
  url?: string
  app?: string
  icon: string
  color: string
}

/** The narrow `ctx.commands` face this plugin registers into. */
interface EnhanceCommandScope {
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

const EDITOR_DEFAULTS: EditorDef[] = [
  { id: 'nvim', type: 'ttyd', label: 'Neovim', command: findCommand(['/opt/homebrew/bin/nvim', '/usr/local/bin/nvim', 'nvim']), icon: 'N', color: '#57a143' },
  { id: 'vscode', type: 'web', label: 'VS Code', command: findCommand(['/opt/homebrew/bin/code', '/usr/local/bin/code', '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code']), icon: 'VS', color: '#007acc' },
]

function normalizeEditors(raw: any): EditorDef[] {
  const merged = new Map<string, EditorDef>(EDITOR_DEFAULTS.map((editor) => [editor.id, { ...editor }]))
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (entry === null || typeof entry !== 'object') continue
      if (typeof entry.id !== 'string' || entry.id === '') continue
      const base: EditorDef = merged.get(entry.id) ?? {
        id: entry.id,
        type: 'ttyd',
        label: entry.id,
        icon: entry.id.slice(0, 2).toUpperCase(),
        color: '#6b7280',
      }
      const type = entry.type === 'novnc' || entry.type === 'web' || entry.type === 'native' || entry.type === 'ttyd'
        ? entry.type
        : base.type
      merged.set(entry.id, {
        ...base,
        type,
        label: typeof entry.label === 'string' && entry.label !== '' ? entry.label : base.label,
        command: typeof entry.command === 'string' && entry.command !== '' ? entry.command : base.command,
        url: typeof entry.url === 'string' && entry.url !== '' ? entry.url : base.url,
        app: typeof entry.app === 'string' && entry.app !== '' ? entry.app : base.app,
        icon: typeof entry.icon === 'string' && entry.icon !== '' ? entry.icon : base.icon,
        color: typeof entry.color === 'string' && entry.color !== '' ? entry.color : base.color,
      })
    }
  }
  return [...merged.values()]
}

function findTtyd(config: any): string | undefined {
  if (typeof config.ttydPath === 'string' && existsSync(config.ttydPath)) return config.ttydPath
  for (const candidate of ['/opt/homebrew/bin/ttyd', '/usr/local/bin/ttyd', '/usr/bin/ttyd']) {
    if (existsSync(candidate)) return candidate
  }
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
function runGit(cwd: string, args: string[], timeout = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(GIT_BIN, ['-C', cwd, ...args], {
      encoding: 'utf8',
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout) => {
      if (error !== null) reject(error)
      else resolve(stdout)
    })
  })
}

/** Last meaningful lines of a failed Git command, for the pane's notice. */
function gitErrorText(error: unknown): string {
  const failure = error as { stderr?: unknown; stdout?: unknown } | null
  const stderr = typeof failure?.stderr === 'string' ? failure.stderr.trim() : ''
  const stdout = typeof failure?.stdout === 'string' ? failure.stdout.trim() : ''
  const text = stderr !== '' ? stderr : stdout
  if (text === '') return error instanceof Error ? error.message : String(error)
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '').slice(-2).join(' ')
}

/** Resolve a directory to its repository root, or undefined outside Git. */
async function gitRepo(cwd: string): Promise<{ root: string; name: string; branch: string } | undefined> {
  if (!existsSync(cwd)) return undefined
  try {
    const root = (await runGit(cwd, ['rev-parse', '--show-toplevel'])).trim()
    if (root === '') return undefined
    let branch = ''
    try {
      branch = (await runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
    } catch {
      // an unborn branch has no name yet
    }
    return { root, name: basename(root), branch }
  } catch {
    return undefined
  }
}

/** git-bug lives outside the login PATH a desktop launch inherits. */
const GIT_BUG_BIN = [
  '/opt/homebrew/bin/git-bug',
  '/usr/local/bin/git-bug',
  join(homedir(), 'go', 'bin', 'git-bug'),
].find((candidate) => existsSync(candidate)) ?? 'git-bug'

/** One issue row the pane's issue menu lists. */
interface IssueRow {
  id: string
  short: string
  title: string
  status: 'open' | 'closed'
  author: string
  created: string
  labels: string[]
}

/** One issue with its comments, for the menu's detail view. */
interface IssueDetail extends IssueRow {
  comments: Array<{ id: string; author: string; message: string }>
}

/** Run git-bug in the repository, bounded in time and output. */
function runGitBug(root: string, args: string[], timeout = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(GIT_BUG_BIN, args, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve(stdout)
          return
        }
        const detail = `${stderr}${stdout}`.trim()
        reject(new Error(detail !== ''
          ? detail.split('\n').map((line) => line.trim()).filter((line) => line !== '').slice(-2).join(' ')
          : error.message))
      })
  })
}

/** The identities git-bug knows in this repository. */
async function gitBugUsers(root: string): Promise<Array<{ name?: string }>> {
  const raw = await runGitBug(root, ['user', '-f', 'json'])
  const parsed = JSON.parse(raw === '' ? '[]' : raw)
  return Array.isArray(parsed) ? parsed : []
}

/** A git config value, or '' when unset. */
async function gitConfigValue(root: string, key: string): Promise<string> {
  try {
    return (await runGit(root, ['config', '--get', key])).trim()
  } catch {
    return ''
  }
}

/**
 * Create the single git-bug identity when the repository has none, taking the
 * name and email from the repository's git identity.
 *
 * @returns the name issues are authored as.
 */
async function ensureGitBugUser(root: string): Promise<string> {
  const users = await gitBugUsers(root)
  if (users.length > 0) return users[0]?.name ?? ''
  const name = (await gitConfigValue(root, 'user.name')) || 'DSH'
  const email = (await gitConfigValue(root, 'user.email')) || 'dsh@localhost'
  await runGitBug(root, ['user', 'new', '--non-interactive', '-n', name, '-e', email])
  return name
}

/** A git-bug id as the CLI accepts it: the human or the full hex id. */
const ISSUE_ID = /^[0-9a-f]{6,64}$/

/** Normalize one `git-bug bug -f json` row. */
function issueRow(raw: any): IssueRow {
  return {
    id: typeof raw?.id === 'string' ? raw.id : '',
    short: typeof raw?.human_id === 'string' ? raw.human_id : '',
    title: typeof raw?.title === 'string' ? raw.title : '',
    status: raw?.status === 'closed' ? 'closed' : 'open',
    author: typeof raw?.author?.name === 'string' ? raw.author.name : '',
    created: typeof raw?.create_time?.time === 'string' ? raw.create_time.time : '',
    labels: Array.isArray(raw?.labels) ? raw.labels.filter((label: unknown): label is string => typeof label === 'string') : [],
  }
}

/** Every issue in the repository, oldest first as git-bug sorts them. */
async function listIssues(root: string): Promise<IssueRow[]> {
  const raw = await runGitBug(root, ['bug', '-f', 'json'])
  const parsed = JSON.parse(raw === '' ? '[]' : raw)
  return Array.isArray(parsed) ? parsed.map(issueRow) : []
}

/**
 * The cycle every issue belongs to. git-bug has no custom fields, so the cycle
 * is one label: `cycle:<year>-<month>`.
 */
function cycleLabel(): string {
  const now = new Date()
  return `cycle:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Give the current cycle label to every issue that has no cycle label yet, and
 * return the list as the client will read it.
 *
 * @param root - repository root.
 * @param rows - issues just read from git-bug.
 * @returns the same rows with the label added where it was written.
 */
async function withCycleLabels(root: string, rows: IssueRow[]): Promise<IssueRow[]> {
  const label = cycleLabel()
  const missing = rows.filter((row) => !row.labels.some((value) => value.startsWith('cycle:')))
  if (missing.length === 0) return rows
  for (const row of missing) {
    try {
      await runGitBug(root, ['bug', 'label', 'new', row.id, label])
    } catch {
      // A label that cannot be written must not hide the issue list.
    }
  }
  const changed = new Set(missing.map((row) => row.id))
  return rows.map((row) => changed.has(row.id) ? { ...row, labels: [...row.labels, label] } : row)
}

/** The issue list with cycle labels enforced. */
async function readIssues(root: string): Promise<IssueRow[]> {
  return withCycleLabels(root, await listIssues(root))
}

/** Cycle names and every label used by the issues, for the pickers. */
function metadataOf(rows: IssueRow[]): { cycle: string; cycles: string[]; labels: string[] } {
  const labels = [...new Set(rows.flatMap((row) => row.labels))].sort((left, right) => left.localeCompare(right))
  const cycles = labels
    .filter((label) => label.startsWith('cycle:'))
    .map((label) => label.slice('cycle:'.length))
    .sort((left, right) => right.localeCompare(left))
  return { cycle: cycleLabel().slice('cycle:'.length), cycles, labels }
}

/** A cycle name: the part after a cycle label prefix. */
const CYCLE_VALUE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/

/** Any git-bug label the pane may write. */
const LABEL_VALUE = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,79}$/

/** One issue's agent run: the worktree it edits, the session that runs it, and where it stands. */
interface IssueAi {
  status: 'working' | 'review' | 'blocked'
  sessionId: string
  worktree: string
  branch: string
  baseSha: string
  startedAt: string
  updatedAt: string
  reason: string
}

/** Per-repository issue state, keyed by repository root and issue id. */
type IssueAiStore = Record<string, Record<string, IssueAi>>

/** Read the issue state file; a missing or broken file is an empty store. */
function readAiStore(path: string): IssueAiStore {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (parsed !== null && typeof parsed === 'object') return parsed as IssueAiStore
  } catch {
    // First run, or a file a crash left half-written.
  }
  return {}
}

/** Replace the issue state file atomically. */
function writeAiStore(path: string, store: IssueAiStore): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = path + '.tmp'
  writeFileSync(temporary, JSON.stringify(store, null, 2), 'utf8')
  renameSync(temporary, path)
}

/** Worktree and branch one issue's agent run owns. */
function issueWorktree(root: string, short: string): { worktree: string; branch: string } {
  const branch = `issue-${short}`
  return { worktree: join(root, '.worktrees', branch), branch }
}

/** Create the issue worktree on first start, and keep `.worktrees/` out of `git status`. */
async function ensureIssueWorktree(root: string, worktree: string, branch: string): Promise<void> {
  if (!existsSync(join(worktree, '.git'))) {
    mkdirSync(dirname(worktree), { recursive: true })
    let branchExists = true
    try {
      await runGit(root, ['rev-parse', '--verify', '--quiet', branch], 10_000)
    } catch {
      branchExists = false
    }
    if (branchExists) await runGit(root, ['worktree', 'add', worktree, branch], 60_000)
    else await runGit(root, ['worktree', 'add', '-b', branch, worktree], 60_000)
  }
  try {
    const excludePath = join(root, '.git', 'info', 'exclude')
    mkdirSync(dirname(excludePath), { recursive: true })
    const current = existsSync(excludePath) ? readFileSync(excludePath, 'utf8') : ''
    if (!current.split(/\r?\n/).some((line) => line.trim() === '.worktrees/')) {
      writeFileSync(excludePath, `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}.worktrees/\n`)
    }
  } catch {
    // The worktree works; the human may see `.worktrees/` as untracked.
  }
}

/** What the agent is asked to do with one issue. */
function issuePrompt(issue: IssueDetail, worktree: string, branch: string): string {
  const comments = issue.comments
    .map((comment) => `- ${comment.author === '' ? 'someone' : comment.author}: ${comment.message}`)
    .join('\n')
  return `Work on git-bug issue #${issue.short}: ${issue.title}

${comments}

Repository worktree: ${worktree}
Branch: ${branch}

Implement the change in that worktree, run the relevant checks, and commit with a message starting "issue ${issue.short}: ". Leave the other branches alone.`
}

/** The rows a repository currently has agent state for. */
function repoAi(store: IssueAiStore, root: string): Record<string, IssueAi> {
  return store[root] ?? {}
}

/**
 * Settle one finished agent turn: a clean worktree with a new commit is ready
 * for review; anything else is blocked with the reason.
 *
 * @param path - the issue state file.
 * @param sessionId - the session whose turn ended.
 */
async function finishIssueTurn(path: string, sessionId: string): Promise<void> {
  const store = readAiStore(path)
  let changed = false
  for (const issues of Object.values(store)) {
    for (const ai of Object.values(issues)) {
      if (ai.sessionId !== sessionId || ai.status !== 'working') continue
      try {
        const dirty = (await runGit(ai.worktree, ['status', '--porcelain'])).trim()
        const head = (await runGit(ai.worktree, ['rev-parse', 'HEAD'])).trim()
        if (dirty === '' && head !== ai.baseSha) {
          ai.status = 'review'
          ai.reason = ''
        } else if (dirty !== '') {
          ai.status = 'blocked'
          ai.reason = 'Uncommitted changes when the turn ended'
        } else {
          ai.status = 'blocked'
          ai.reason = 'No commit when the turn ended'
        }
        ai.updatedAt = new Date().toISOString()
        changed = true
      } catch {
        // A removed worktree keeps its last state; Start recreates it.
      }
    }
  }
  if (changed) writeAiStore(path, store)
}



/** One issue with its comments. */
async function showIssue(root: string, id: string): Promise<IssueDetail> {
  const parsed = JSON.parse(await runGitBug(root, ['bug', 'show', id, '-f', 'json']))
  return {
    ...issueRow(parsed),
    comments: Array.isArray(parsed?.comments)
      ? parsed.comments.map((comment: any) => ({
          id: typeof comment?.id === 'string' ? comment.id : '',
          author: typeof comment?.author?.name === 'string' ? comment.author.name : '',
          message: typeof comment?.message === 'string' ? comment.message : '',
        }))
      : [],
  }
}

interface GitCommitInfo {
  hash: string
  short: string
  author: string
  date: string
  parents: string[]
  subject: string
  refs: GitRefName[]
}

/** Every branch, remote branch and tag, keyed by commit. */
async function gitRefs(root: string): Promise<Map<string, GitRefName[]>> {
  let output = ''
  try {
    output = await runGit(root, [
      'for-each-ref', '--format=%(objectname) %(refname) %(symref)', 'refs/heads', 'refs/remotes', 'refs/tags',
    ])
  } catch {
    return new Map()
  }
  return parseRefs(output)
}

/** Recent commits, newest first; an unborn branch has none. */
async function gitLog(root: string): Promise<GitCommitInfo[]> {
  let output = ''
  try {
    output = await runGit(root, ['log', '-n', '32', '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%P%x1f%s'])
  } catch {
    return []
  }
  const refs = await gitRefs(root)
  return output.split('\n').filter((line) => line !== '').map((line) => {
    const [hash = '', short = '', author = '', date = '', parents = '', subject = ''] = line.split('\x1f')
    return {
      hash, short, author, date, parents: parents.split(' ').filter((parent) => parent !== ''), subject,
      refs: refs.get(hash) ?? [],
    }
  })
}

/** Changed files for one commit, or for the working tree. */
async function gitChanges(root: string, rev: string) {
  if (rev === 'current') {
    const entries = parseStatusEntries(await runGit(root, ['status', '--porcelain', '-z', '--untracked-files=all']))
    let counts = new Map<string, { additions: number | null; deletions: number | null }>()
    try {
      counts = parseNumstatZ(await runGit(root, ['diff', '--numstat', '-z', '-M', 'HEAD']))
    } catch {
      // an unborn HEAD has nothing to diff against
    }
    return entries.map(({ path, oldPath, index, worktree, code }) => ({
      path, oldPath, status: code, index, worktree, ...(counts.get(path) ?? {}),
    }))
  }
  const rows = parseNameStatusZ(await runGit(root, [
    'diff-tree', '--no-commit-id', '--name-status', '-z', '-r', '-M', '--root', rev,
  ]))
  let counts = new Map<string, { additions: number | null; deletions: number | null }>()
  try {
    counts = parseNumstatZ(await runGit(root, [
      'diff-tree', '--no-commit-id', '--numstat', '-z', '-r', '-M', '--root', rev,
    ]))
  } catch {
    // counts are decoration; the file list still renders
  }
  return rows.map((row) => ({ ...row, ...(counts.get(row.path) ?? {}) }))
}

/** Unified diff for one file, capped for the browser. */
async function gitDiff(root: string, rev: string, path: string): Promise<{ diff: string; truncated?: boolean }> {
  const args = rev === 'current'
    ? ['diff', '-M', 'HEAD', '--', path]
    : ['show', '--format=', '--patch', '-M', rev, '--', path]
  let output = ''
  try {
    output = await runGit(root, args)
  } catch {
    output = ''
  }
  if (output.length > GIT_MAX_FILE) return { diff: output.slice(0, GIT_MAX_FILE), truncated: true }
  return { diff: output }
}

export function apply(ctx: any, config: any = {}) {
  const here = dirname(fileURLToPath(import.meta.url))
  const rootDir = existsSync(join(here, 'config.json')) ? here : join(here, '..')
  const configPath = join(rootDir, 'config.json')
  const issueAiPath = join(rootDir, 'issues-ai.json')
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
        : { left: ['session'], center: ['cwd'], right: ['status', 'time'] },
      virtualGroups: raw.virtualGroups !== false,
      splitPanes: raw.splitPanes !== false,
      rightbar: raw.rightbar !== false,
      flow: raw.flow !== false,
      gitSplit: raw.gitSplit !== false,
    }
  }
  const ttydPath = findTtyd(config)
  const shells = discoverShells()
  const maxTerminals = Number.isFinite(config.maxTerminals) ? config.maxTerminals : 6
  const terminals = new Map<string, any>()
  const badgesPath = join(rootDir, 'badges.json')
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

  const maxEditors = 5
  const editors = new Map<string, any>()
  let editorSequence = 0

  const editorDefs = () => normalizeEditors(readRaw().editors)

  const editorCwd = (requested?: string) => {
    if (typeof requested === 'string' && requested !== '' && existsSync(requested)) return requested
    const raw = readRaw()
    if (typeof raw.editorCwd === 'string' && existsSync(raw.editorCwd)) return raw.editorCwd
    return process.env.HOME ?? process.cwd()
  }

  const commandReady = (command?: string) => typeof command === 'string' && command !== ''
    && (command.includes('/') ? existsSync(command) : findCommand([command]) !== undefined)

  const editorAvailability = (editor: EditorDef) => {
    if (editor.type === 'novnc') {
      return typeof editor.url === 'string' && editor.url !== ''
        ? { available: true }
        : { available: false, reason: 'no noVNC URL configured' }
    }
    if (editor.type === 'native') {
      const ready = editor.app !== undefined ? appExists(editor.app) : commandReady(editor.command)
      return ready ? { available: true } : { available: false, reason: `${editor.app ?? editor.command} not installed` }
    }
    if (editor.type === 'web') {
      return commandReady(editor.command) ? { available: true } : { available: false, reason: 'CLI not found' }
    }
    if (ttydPath === undefined) return { available: false, reason: 'ttyd not found' }
    return commandReady(editor.command) ? { available: true } : { available: false, reason: `${editor.command} not found` }
  }

  const editorStatus = () => ({
    editors: editorDefs().map((editor) => ({
      id: editor.id,
      label: editor.label,
      type: editor.type,
      icon: editor.icon,
      color: editor.color,
      ...editorAvailability(editor),
    })),
    running: [...editors.values()].map((editor) => ({ editorId: editor.editorId, url: editor.url })),
  })

  const editorEnv = () => ({
    ...process.env,
    PATH: `${EDITOR_PATH}:${process.env.PATH ?? ''}`,
    COLORTERM: 'truecolor',
  })

  const waitForPort = (port: number, timeoutMs: number) => new Promise<void>((resolve, reject) => {
    const deadline = Date.now() + timeoutMs
    const attempt = () => {
      const socket = connect(port, '127.0.0.1')
      socket.once('connect', () => {
        socket.destroy()
        resolve()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() > deadline) reject(new Error('timed out waiting for the editor server'))
        else setTimeout(attempt, 200)
      })
    }
    attempt()
  })

  // The VS Code web server sends X-Frame-Options and frame-ancestors, so the tab
  // reaches it through this loopback proxy, which also carries its WebSocket.
  const startProxy = (targetPort: number) => new Promise<any>((resolve, reject) => {
    const server = createHttpServer((req, res) => {
      const upstream = request({
        host: '127.0.0.1',
        port: targetPort,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${targetPort}` },
      }, (up) => {
        const headers = { ...up.headers }
        delete headers['x-frame-options']
        delete headers['content-security-policy']
        delete headers['content-security-policy-report-only']
        res.writeHead(up.statusCode ?? 502, headers)
        up.pipe(res)
      })
      upstream.on('error', () => {
        if (!res.headersSent) res.writeHead(502)
        res.end('editor proxy error')
      })
      req.pipe(upstream)
    })
    server.on('upgrade', (req, socket, head) => {
      const upstream = connect(targetPort, '127.0.0.1', () => {
        const headers = { ...req.headers, host: `127.0.0.1:${targetPort}`, origin: `http://127.0.0.1:${targetPort}` }
        upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(headers).map(([key, value]) => `${key}: ${value}`).join('\r\n')}\r\n\r\n`)
        if (head !== undefined && head.length > 0) upstream.write(head)
        upstream.pipe(socket)
        socket.pipe(upstream)
      })
      upstream.on('error', () => socket.destroy())
      socket.on('error', () => upstream.destroy())
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, port: typeof address === 'object' && address !== null ? address.port : 0 })
    })
  })

  const killEditorProcess = (proc: any) => {
    if (proc === undefined || proc === null || proc.exitCode !== null) return
    try {
      process.kill(-proc.pid, 'SIGTERM')
    } catch {
      try {
        proc.kill('SIGTERM')
      } catch {
        // already gone
      }
    }
  }

  // One process per editor and workspace folder: each workspace gets its own editor with its own cwd.
  const editorKey = (editorId: string, cwd: string) => `${editorId}\u0000${cwd}`

  const stopEditorEntry = (key: string) => {
    const editor = editors.get(key)
    if (editor === undefined) return false
    editors.delete(key)
    killEditorProcess(editor.proc)
    try {
      editor.proxy?.server?.close()
    } catch {
      // already closed
    }
    return true
  }

  const stopEditor = (editorId: string) => {
    let stopped = false
    for (const key of [...editors.keys()]) {
      if (editors.get(key)?.editorId === editorId) stopped = stopEditorEntry(key) || stopped
    }
    return stopped
  }

  const startEditor = async (editorId: string, requestedCwd?: string) => {
    // shortcut: one process per editor per cwd survives its tab closing, at most five, killed on plugin unload.
    const def = editorDefs().find((editor) => editor.id === editorId)
    if (def === undefined) throw new Error(`unknown editor: ${editorId}`)
    if (def.type === 'novnc') {
      if (typeof def.url !== 'string' || def.url === '') throw new Error('noVNC URL not configured')
      return { editorId: def.id, url: def.url }
    }
    const cwd = editorCwd(requestedCwd)
    const key = editorKey(def.id, cwd)
    const existing = editors.get(key)
    if (existing !== undefined) return { editorId: def.id, url: existing.url }
    if (editors.size >= maxEditors) throw new Error('editor limit reached')

    if (def.type === 'native') {
      if (def.app === undefined || !appExists(def.app)) throw new Error(`${def.app ?? def.id} not installed`)
      const proc = spawn('open', ['-a', def.app, cwd], { stdio: 'ignore' })
      await new Promise((resolve) => setTimeout(resolve, 300))
      if (proc.exitCode !== null && proc.exitCode !== 0) throw new Error(`could not open ${def.app}`)
      return { editorId: def.id, native: true, label: def.label }
    }

    if (def.type === 'web') {
      if (!commandReady(def.command)) throw new Error('CLI not found')
      const port = await freePort()
      const args = [
        'serve-web',
        '--host', '127.0.0.1',
        '--port', String(port),
        '--without-connection-token',
        '--accept-server-license-terms',
        '--disable-telemetry',
        '--default-folder', cwd,
      ]
      const proc = spawn(def.command as string, args, { stdio: ['ignore', 'ignore', 'pipe'], env: editorEnv(), detached: true })
      const entry: any = { editorId: def.id, id: `e${++editorSequence}`, port, proc, url: undefined }
      editors.set(key, entry)
      proc.stderr.on('data', () => {})
      proc.on('exit', () => {
        if (editors.get(key) === entry) editors.delete(key)
        try {
          entry.proxy?.server?.close()
        } catch {
          // already closed
        }
      })
      try {
        await waitForPort(port, 30_000)
        const proxy = await startProxy(port)
        entry.proxy = proxy
        entry.url = `http://127.0.0.1:${proxy.port}/`
      } catch (error) {
        stopEditorEntry(key)
        throw error
      }
      return { editorId: def.id, url: entry.url }
    }

    if (ttydPath === undefined) throw new Error('ttyd not found')
    if (!commandReady(def.command)) throw new Error(`${def.command} not found`)
    const port = await freePort()
    const args = [
      '-p', String(port),
      '-i', '127.0.0.1',
      '-W',
      '-w', cwd,
      '-t', `theme=${JSON.stringify(DEFAULT_THEME)}`,
      '-t', `fontSize=${Number.isFinite(config.fontSize) ? config.fontSize : 13}`,
      '-t', `fontFamily=${typeof config.fontFamily === 'string' && config.fontFamily !== ''
        ? config.fontFamily
        : "'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', monospace"}`,
      '-t', `titleFixed=${def.label}`,
      def.command as string,
    ]
    const proc = spawn(ttydPath, args, { stdio: ['ignore', 'ignore', 'pipe'], env: editorEnv(), detached: true })
    const entry = { editorId: def.id, id: `e${++editorSequence}`, port, proc, url: `http://127.0.0.1:${port}/` }
    editors.set(key, entry)
    proc.on('exit', () => {
      if (editors.get(key) === entry) editors.delete(key)
    })
    proc.stderr.on('data', () => {})
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (proc.exitCode !== null) {
      editors.delete(key)
      throw new Error(`${def.command} exited before listening`)
    }
    return { editorId: def.id, url: entry.url }
  }

  const commandHelp = 'Subcommands: status, terminal [shell], editor [id], stop <terminal|editor> <id>, config'

  const runCommand = async (rawInput: string): Promise<{ kind: 'success' | 'error'; text: string }> => {
    const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
    const sub = parts[0] ?? ''
    if (sub === '' || sub === 'help') return { kind: 'success', text: commandHelp }
    if (sub === 'status') {
      const ready = editorStatus().editors.filter((editor) => editor.available).map((editor) => editor.label)
      return {
        kind: 'success',
        text: [
          `ttyd: ${ttydPath ?? 'not found'}`,
          `terminals: ${terminals.size}/${maxTerminals}`,
          `editors ready: ${ready.length > 0 ? ready.join(', ') : 'none'}`,
        ].join('\n'),
      }
    }
    if (sub === 'terminal') {
      const terminal = await create({ shell: parts[1] })
      return { kind: 'success', text: `Terminal ${terminal.id} ready: ${terminal.url}` }
    }
    if (sub === 'editor') {
      const id = parts[1] ?? editorDefs().find((editor) => editorAvailability(editor).available)?.id
      if (id === undefined) return { kind: 'error', text: 'No editor is available.' }
      const started = await startEditor(id)
      return {
        kind: 'success',
        text: started.url !== undefined ? `${id} ready: ${started.url}` : `${id} opened on your desktop.`,
      }
    }
    if (sub === 'stop') {
      const kind = parts[1]
      const id = parts[2]
      if (id === undefined || (kind !== 'terminal' && kind !== 'editor')) {
        return { kind: 'error', text: 'Usage: /enhance stop <terminal|editor> <id>' }
      }
      const stopped = kind === 'terminal' ? close(id) : stopEditor(id)
      return stopped
        ? { kind: 'success', text: `Stopped ${kind} ${id}.` }
        : { kind: 'error', text: `No ${kind} ${id}.` }
    }
    if (sub === 'config') return { kind: 'success', text: JSON.stringify(readConfig(), null, 2) }
    return { kind: 'error', text: `Unknown subcommand "${sub}". ${commandHelp}` }
  }

  // Optional: a headless composition has no command registry, and the plugin still works.
  ctx.inject(['commands'], (scope: EnhanceCommandScope) => {
    scope.effect(() => scope.commands.register({
      name: 'enhance',
      description: 'Open a terminal or editor, or report dsh-enhance status',
      input: { hint: '<status|terminal|editor|stop|config>' },
      handler: ({ rawInput }) => runCommand(rawInput),
    }), 'dsh-enhance: /enhance command')
  })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/editors',
    handler: async (req, res) => {
      try {
        if (req.method === 'GET') {
          sendJson(res, 200, editorStatus())
          return
        }
        if (req.method === 'POST') {
          const body = await readJson(req)
          if (body.op === 'stop') {
            sendJson(res, 200, { ok: stopEditor(body.editorId) })
            return
          }
          const started = await startEditor(
            typeof body.editor === 'string' ? body.editor : '',
            typeof body.cwd === 'string' ? body.cwd : undefined,
          )
          sendJson(res, 200, { ok: true, ...started })
          return
        }
        sendJson(res, 405, { error: 'method not allowed' })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-enhance: editor route')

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

  // Repository view and the working-tree actions for the split Git pane.
  // Every path resolves under the repository root and symlinks may not leave it.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/git',
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        const cwd = url.searchParams.get('cwd') ?? ''
        const op = url.searchParams.get('op') ?? 'repo'
        if (cwd === '' || !existsSync(cwd)) throw new Error('cwd not found')
        const repo = await gitRepo(cwd)
        if (repo === undefined) {
          sendJson(res, 200, { root: null })
          return
        }
        const realRoot = realpathSync(repo.root)

        // Ref changes (commit, checkout, merge) push immediately; the client's
        // poll stays as the fallback for outside working-tree edits.
        if (req.method === 'GET' && op === 'watch') {
          const gitDir = (await runGit(repo.root, ['rev-parse', '--absolute-git-dir'])).trim()
          let timer: ReturnType<typeof setTimeout> | null = null
          const notify = (): void => {
            if (timer !== null) return
            timer = setTimeout(() => {
              timer = null
              try {
                res.write('data: changed\n\n')
              } catch {
                // The close handler owns cleanup.
              }
            }, 120)
          }
          let watcher: ReturnType<typeof watch>
          try {
            watcher = watch(gitDir, { recursive: true }, (_event, filename) => {
              const name = typeof filename === 'string' ? filename : ''
              // `git status` may rewrite its index; waking on that would loop.
              if (name.startsWith('index') || name.endsWith('.lock')) return
              notify()
            })
          } catch {
            sendJson(res, 200, { root: null })
            return
          }
          res.writeHead(200, {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          })
          res.write('retry: 2000\n\n')
          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n')
            } catch {
              // The close handler owns cleanup.
            }
          }, 25_000)
          let closed = false
          req.on('close', () => {
            if (closed) return
            closed = true
            clearInterval(heartbeat)
            if (timer !== null) clearTimeout(timer)
            try {
              watcher.close()
            } catch {
              // Already gone with the workspace.
            }
          })
          return
        }

        // Writes run only for a resolved repository, with no shell and no
        // user-supplied flags; the commit message and the edited file body are
        // the only free text, and every path stays under the root.
        if (req.method === 'POST') {
          const body = await readJson(req)
          const path = typeof body.path === 'string' ? body.path : ''
          // One path, a folder, or a multi-file selection; [] means everything.
          const paths: string[] = Array.isArray(body.paths)
            ? body.paths.filter((entry: unknown): entry is string => typeof entry === 'string' && entry !== '')
            : path === '' ? [] : [path]
          if (paths.length > 200) throw new Error('too many paths') // shortcut: 200 per call, batch if needed
          for (const entry of paths) {
            if (safeJoin(realRoot, entry) === undefined) throw new Error('path outside the repository')
          }
          if (op === 'stage') {
            await runGit(repo.root, paths.length === 0 ? ['add', '-A'] : ['add', '-A', '--', ...paths])
            sendJson(res, 200, { ok: true })
            return
          }
          if (op === 'unstage') {
            try {
              await runGit(repo.root, paths.length === 0
                ? ['reset', '-q', 'HEAD']
                : ['reset', '-q', 'HEAD', '--', ...paths])
            } catch {
              // An unborn HEAD has no commit to reset to; drop the index entries.
              await runGit(repo.root, ['rm', '--cached', '-r', '-f', '-q', '--', ...(paths.length === 0 ? ['.'] : paths)])
            }
            sendJson(res, 200, { ok: true })
            return
          }
          if (op === 'write') {
            if (paths.length !== 1) throw new Error('one path required')
            const content = typeof body.content === 'string' ? body.content : null
            if (content === null) throw new Error('content required')
            if (Buffer.byteLength(content, 'utf8') > GIT_MAX_FILE) throw new Error('file too large')
            const target = safeJoin(realRoot, paths[0])
            if (target === undefined) throw new Error('path outside the repository')
            const real = realpathSync(target)
            if (!withinRoot(realRoot, real)) throw new Error('path outside the repository')
            const before = statSync(real)
            if (!before.isFile()) throw new Error('not a file')
            const mtime = typeof body.mtime === 'number' ? body.mtime : undefined
            if (mtime !== undefined && Math.abs(before.mtimeMs - mtime) > 1) {
              throw new Error('file changed on disk; reload and retry')
            }
            writeFileSync(real, content, 'utf8')
            sendJson(res, 200, { ok: true, mtime: statSync(real).mtimeMs })
            return
          }
          if (op === 'commit') {
            const message = typeof body.message === 'string' ? body.message.trim() : ''
            if (message === '') throw new Error('commit message required')
            if (message.length > 2_000) throw new Error('commit message too long')
            await runGit(repo.root, ['commit', '-m', message])
            sendJson(res, 200, { ok: true, hash: (await runGit(repo.root, ['rev-parse', '--short', 'HEAD'])).trim() })
            return
          }
          if (op === 'push') {
            const setUpstream = body.upstream === true
            try {
              const output = await runGit(repo.root, setUpstream
                ? ['push', '--set-upstream', 'origin', repo.branch]
                : ['push'], 60_000)
              const message = output.trim().split('\n').map((line) => line.trim()).filter((line) => line !== '').pop() ?? ''
              sendJson(res, 200, { ok: true, message })
              return
            } catch (error) {
              // A branch with no tracking remote is not a failed push: the pane
              // offers the --set-upstream retry instead of a red notice.
              const failure = error as { stderr?: unknown } | null
              const text = typeof failure?.stderr === 'string' ? failure.stderr : (error instanceof Error ? error.message : '')
              if (setUpstream || repo.branch === '' || repo.branch === 'HEAD' || !/has no upstream branch/u.test(text)) throw error
              sendJson(res, 200, { ok: false, warning: 'no-upstream', branch: repo.branch })
              return
            }
          }
          if (op === 'fetch') {
            await runGit(repo.root, ['fetch'], 60_000)
            sendJson(res, 200, { ok: true })
            return
          }
          if (op === 'merge') {
            // Only a ref name from our own `for-each-ref` output; never a flag.
            const ref = typeof body.ref === 'string' ? body.ref : ''
            if (!/^[A-Za-z0-9][A-Za-z0-9._/@+-]{0,200}$/u.test(ref) || ref.includes('..')) {
              throw new Error('bad ref')
            }
            const output = await runGit(repo.root, ['merge', '--no-edit', ref], 120_000)
            const message = output.trim().split('\n').map((line) => line.trim()).filter((line) => line !== '').pop() ?? ''
            sendJson(res, 200, { ok: true, ref, message })
            return
          }
          throw new Error('unknown op')
        }
        if (op === 'repo') {
          let head = ''
          try {
            head = (await runGit(repo.root, ['rev-parse', 'HEAD'])).trim()
          } catch {
            // an unborn branch has no commit yet
          }
          sendJson(res, 200, { ...repo, head, commits: await gitLog(repo.root) })
          return
        }
        if (op === 'changes') {
          const rev = url.searchParams.get('rev') ?? 'current'
          if (rev !== 'current' && !/^[0-9a-fA-F]{4,40}$/u.test(rev)) throw new Error('bad revision')
          sendJson(res, 200, { files: await gitChanges(repo.root, rev) })
          return
        }
        if (op === 'diff') {
          const rev = url.searchParams.get('rev') ?? 'current'
          if (rev !== 'current' && !/^[0-9a-fA-F]{4,40}$/u.test(rev)) throw new Error('bad revision')
          const path = url.searchParams.get('path') ?? ''
          if (path === '' || safeJoin(realRoot, path) === undefined) throw new Error('path outside the repository')
          sendJson(res, 200, { path, ...(await gitDiff(repo.root, rev, path)) })
          return
        }
        if (op === 'file') {
          const path = url.searchParams.get('path') ?? ''
          const rev = url.searchParams.get('rev') ?? 'current'
          if (safeJoin(realRoot, path) === undefined) throw new Error('path outside the repository')
          if (rev !== 'current') {
            if (!/^[0-9a-fA-F]{4,40}$/u.test(rev)) throw new Error('bad revision')
            const text = await runGit(repo.root, ['show', rev + ':' + path])
            if (text.length > GIT_MAX_FILE) {
              sendJson(res, 200, { path, size: text.length, tooLarge: true })
              return
            }
            const binary = text.slice(0, 8192).includes('\0')
            sendJson(res, 200, { path, size: text.length, binary, content: binary ? '' : text })
            return
          }
          const target = safeJoin(realRoot, path)
          if (target === undefined) throw new Error('path outside the repository')
          const real = realpathSync(target)
          if (!withinRoot(realRoot, real)) throw new Error('path outside the repository')
          const stat = statSync(real)
          if (!stat.isFile()) throw new Error('not a file')
          if (stat.size > GIT_MAX_FILE) {
            sendJson(res, 200, { path, size: stat.size, tooLarge: true })
            return
          }
          const bytes = readFileSync(real)
          const binary = bytes.subarray(0, 8192).includes(0)
          sendJson(res, 200, { path, size: stat.size, mtime: stat.mtimeMs, binary, content: binary ? '' : bytes.toString('utf8') })
          return
        }
        sendJson(res, 400, { error: 'unknown op' })
      } catch (error) {
        sendJson(res, 400, { error: gitErrorText(error) })
      }
    },
  }), 'dsh-enhance: git route')

  // Issues for the Git pane's menu: git-bug refs in the same repository, with
  // one identity created from the repository's git config when none exists.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-enhance/issues',
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        const body = req.method === 'POST' ? await readJson(req) : {}
        const cwd = req.method === 'POST'
          ? (typeof body.cwd === 'string' ? body.cwd : '')
          : (url.searchParams.get('cwd') ?? '')
        if (cwd === '' || !existsSync(cwd)) throw new Error('cwd not found')
        const repo = await gitRepo(cwd)
        if (repo === undefined) {
          sendJson(res, 200, { available: false, reason: 'not a repository' })
          return
        }
        const root = realpathSync(repo.root)
        const op = req.method === 'POST'
          ? (typeof body.op === 'string' ? body.op : '')
          : (url.searchParams.get('op') ?? 'list')
        const issueId = req.method === 'POST'
          ? (typeof body.id === 'string' ? body.id : '')
          : (url.searchParams.get('id') ?? '')
        const text = (value: unknown, limit: number): string => {
          const trimmed = typeof value === 'string' ? value.trim() : ''
          if (trimmed.length > limit) throw new Error('text is too long')
          return trimmed
        }

        if (op === 'list') {
          const rows = await readIssues(root)
          const meta = metadataOf(rows)
          sendJson(res, 200, {
            available: true,
            user: await ensureGitBugUser(root),
            cycle: meta.cycle,
            cycles: meta.cycles,
            labels: meta.labels,
            issues: rows,
            ai: repoAi(readAiStore(issueAiPath), root),
          })
          return
        }
        if (op === 'show') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          await ensureGitBugUser(root)
          sendJson(res, 200, { issue: await showIssue(root, issueId) })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        if (op === 'new') {
          const title = text(body.title, 200)
          const message = text(body.message, 100_000)
          const cycle = text(body.cycle, 40)
          if (title === '') throw new Error('title is required')
          if (cycle !== '' && !CYCLE_VALUE.test(cycle)) throw new Error('invalid cycle name')
          await ensureGitBugUser(root)
          const output = await runGitBug(root, message === ''
            ? ['bug', 'new', '-t', title, '--non-interactive']
            : ['bug', 'new', '-t', title, '-m', message, '--non-interactive'])
          // Name the issue's cycle now; the list read below fills the rest.
          const created = /^([0-9a-f]{6,64})\s+created/m.exec(output)?.[1]
          if (created !== undefined && cycle !== '') {
            try {
              await runGitBug(root, ['bug', 'label', 'new', created, 'cycle:' + cycle])
            } catch {
              // The label is not worth failing the issue for.
            }
          }
          sendJson(res, 200, { ok: true, issues: await readIssues(root) })
          return
        }
        if (op === 'title') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          const title = text(body.title, 200)
          if (title === '') throw new Error('title is required')
          await ensureGitBugUser(root)
          await runGitBug(root, ['bug', 'title', 'edit', issueId, '-t', title, '--non-interactive'])
          sendJson(res, 200, { ok: true, issue: await showIssue(root, issueId) })
          return
        }
        if (op === 'commentEdit') {
          const commentId = typeof body.commentId === 'string' ? body.commentId : ''
          if (!ISSUE_ID.test(commentId)) throw new Error('invalid comment id')
          const message = text(body.message, 100_000)
          if (message === '') throw new Error('message is required')
          await ensureGitBugUser(root)
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          await runGitBug(root, ['bug', 'comment', 'edit', commentId, '-m', message, '--non-interactive'])
          sendJson(res, 200, { ok: true, issue: await showIssue(root, issueId) })
          return
        }
        if (op === 'label') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          const label = text(body.label, 80)
          if (!LABEL_VALUE.test(label)) throw new Error('invalid label')
          if (body.action !== 'add' && body.action !== 'remove') throw new Error('action must be add or remove')
          await ensureGitBugUser(root)
          // Adding a cycle label replaces the issue's other cycle labels.
          if (body.action === 'add' && label.startsWith('cycle:')) {
            const current = await showIssue(root, issueId)
            for (const existing of current.labels) {
              if (!existing.startsWith('cycle:') || existing === label) continue
              try {
                await runGitBug(root, ['bug', 'label', 'rm', issueId, existing])
              } catch {
                // A failed removal leaves the old label; the add below still runs.
              }
            }
          }
          await runGitBug(root, ['bug', 'label', body.action === 'add' ? 'new' : 'rm', issueId, label])
          sendJson(res, 200, { ok: true, issue: await showIssue(root, issueId) })
          return
        }
        if (op === 'start') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          const issue = await showIssue(root, issueId)
          if (issue.status === 'closed') throw new Error('Reopen the issue before starting')
          const controller = ctx.get('sessionController')
          if (controller === undefined) throw new Error('Session creation is unavailable in this profile')
          const { worktree, branch } = issueWorktree(root, issue.short)
          await ensureIssueWorktree(root, worktree, branch)
          const store = readAiStore(issueAiPath)
          const previous = store[root]?.[issue.id]
          const baseSha = (await runGit(worktree, ['rev-parse', 'HEAD'])).trim()
          const prompt = issuePrompt(issue, worktree, branch)
          const send = (sessionId: string) => controller.prompt({
            requestId: randomUUID(),
            sessionId,
            mode: 'queue',
            content: [{ type: 'text', text: prompt }],
          }, new AbortController().signal)
          let sessionId = previous?.sessionId ?? ''
          if (sessionId !== '') {
            try {
              await send(sessionId)
            } catch {
              sessionId = ''
            }
          }
          if (sessionId === '') {
            const created = await controller.create({ cwd: worktree })
            sessionId = created.sessionId
            await send(sessionId)
          }
          const state: IssueAi = {
            status: 'working',
            sessionId,
            worktree,
            branch,
            baseSha,
            startedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            reason: '',
          }
          store[root] = { ...(store[root] ?? {}), [issue.id]: state }
          writeAiStore(issueAiPath, store)
          sendJson(res, 200, { ok: true, ai: state })
          return
        }
        if (op === 'comment') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          const message = text(body.message, 100_000)
          if (message === '') throw new Error('message is required')
          await ensureGitBugUser(root)
          await runGitBug(root, ['bug', 'comment', 'new', issueId, '-m', message, '--non-interactive'])
          sendJson(res, 200, { ok: true, issue: await showIssue(root, issueId) })
          return
        }
        if (op === 'status') {
          if (!ISSUE_ID.test(issueId)) throw new Error('invalid issue id')
          if (body.status !== 'open' && body.status !== 'closed') throw new Error('status must be open or closed')
          await ensureGitBugUser(root)
          await runGitBug(root, ['bug', 'status', body.status === 'closed' ? 'close' : 'open', issueId])
          sendJson(res, 200, { ok: true, issue: await showIssue(root, issueId) })
          return
        }
        sendJson(res, 400, { error: 'unknown op' })
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error)
        sendJson(res, 400, { error: /ENOENT/.test(text) ? 'git-bug is not installed' : text })
      }
    },
  }), 'dsh-enhance: issues route')

  // A finished agent turn on an issue worktree settles that issue's state.
  ctx.effect(() => ctx.on('session/event', (session: any, event: any) => {
    if (event?.type !== 'turn/end') return
    void finishIssueTurn(issueAiPath, session.id)
  }), 'dsh-enhance: issue turn end')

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
    for (const key of [...editors.keys()]) stopEditorEntry(key)
  }, 'dsh-enhance: terminal cleanup')
}
