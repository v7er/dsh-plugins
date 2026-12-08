/**
 * Fashlight Host half: a self-contained task board — projects, cycles, and
 * issues — plus one agent session per issue.
 *
 * Everything lives in `fashlight.db` beside this module; `config.json` holds
 * boards (named sets of git workspaces) and the prompt template. No remote
 * tracker is involved.
 *
 * @module @local/dsh-fashlight
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'

export const name = 'dsh-fashlight'

/** The board is served over HTTP; the rest is looked up lazily. */
export const inject = ['webServer', 'tools']

const here = dirname(fileURLToPath(import.meta.url))
const configPath = join(here, 'config.json')
const databasePath = process.env.DSH_FASHLIGHT_DB ?? join(here, 'fashlight.db')
const MAX_BODY_BYTES = 1_000_000
const GIT_MAX_BUFFER = 20 * 1024 * 1024
const DIFF_LIMIT = 1_000_000
const execFileAsync = promisify(execFile)

/** The narrow `ctx.commands` face this plugin registers into. */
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

const DEFAULT_PROMPT = `Work on Fashlight issue {identifier}: {title}

{url}

{description}
{comments}

Repository: {path}

Implement the change, run the relevant checks, and summarize what you did.`

const DEFAULTS = {
  promptTemplate: '',
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  comments TEXT NOT NULL DEFAULT '[]',
  labels TEXT NOT NULL DEFAULT '[]',
  url TEXT NOT NULL DEFAULT '',
  state_id TEXT NOT NULL DEFAULT '',
  state_name TEXT NOT NULL DEFAULT '',
  state_type TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  team_id TEXT NOT NULL DEFAULT '',
  board_id TEXT NOT NULL DEFAULT '',
  workspace_id TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  session_id TEXT,
  source TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  cycle_id TEXT NOT NULL DEFAULT '',
  turn_id TEXT NOT NULL DEFAULT '',
  cycle_name TEXT NOT NULL DEFAULT '',
  cycle_number TEXT NOT NULL DEFAULT '',
  cycle_starts_at TEXT NOT NULL DEFAULT '',
  cycle_ends_at TEXT NOT NULL DEFAULT '',
  milestone_id TEXT NOT NULL DEFAULT '',
  milestone_name TEXT NOT NULL DEFAULT '',
  milestone_target_date TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 0,
  estimate REAL NOT NULL DEFAULT 0,
  sequence INTEGER NOT NULL DEFAULT 0,
  branch TEXT NOT NULL DEFAULT '',
  base_sha TEXT NOT NULL DEFAULT '',
  commit_hash TEXT NOT NULL DEFAULT '',
  diff_stat TEXT NOT NULL DEFAULT '',
  submit_summary TEXT NOT NULL DEFAULT '',
  review_state TEXT NOT NULL DEFAULT 'none',
  review_reason TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  archived_at TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  synced_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS cycles (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL DEFAULT '',
  workspace_id TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  number TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL DEFAULT '',
  ends_at TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'idle',
  branch TEXT NOT NULL DEFAULT '',
  worktree_path TEXT NOT NULL DEFAULT '',
  dsh_workspace_id TEXT NOT NULL DEFAULT '',
  base_branch TEXT NOT NULL DEFAULT '',
  base_sha TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT '',
  closed_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL DEFAULT '',
  cycle_id TEXT NOT NULL DEFAULT '',
  workspace_id TEXT NOT NULL DEFAULT '',
  number INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  worktree_path TEXT NOT NULL DEFAULT '',
  dsh_workspace_id TEXT NOT NULL DEFAULT '',
  base_branch TEXT NOT NULL DEFAULT '',
  base_sha TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'working',
  started_at TEXT NOT NULL DEFAULT '',
  finished_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  target_date TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

const message = error => (error instanceof Error ? error.message : String(error))

function sendJson(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'cache-control': 'no-store',
  })
  res.end(data)
}

function readJson(req): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > MAX_BODY_BYTES) {
        req.destroy()
        reject(new Error('request body too large'))
      }
    })
    req.on('end', () => {
      try {
        resolve(raw === '' ? {} : JSON.parse(raw))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function text(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function parseComments(value) {
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function parseLabels(value) {
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter(label => typeof label === 'string') : []
  } catch {
    return []
  }
}

/** Run git in one directory without a shell; throws with git's own stderr. */
async function git(cwd, args) {
  try {
    const { stdout } = await execFileAsync('git', ['-C', cwd, ...args], { maxBuffer: GIT_MAX_BUFFER })
    return stdout.trim()
  } catch (error) {
    const stderr = (error as { stderr?: unknown })?.stderr
    const detail = typeof stderr === 'string' ? stderr.trim() : ''
    throw new Error(`git ${args.join(' ')} failed${detail === '' ? '' : `: ${detail}`}`)
  }
}

/** Run git when failure is an acceptable answer (missing ref, no remote). */
async function gitSafe(cwd, args) {
  try {
    return await git(cwd, args)
  } catch {
    return ''
  }
}

/** Branch-safe slug for a cycle number or name. */
function branchSlug(value) {
  const slug = String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return slug === '' ? 'cycle' : slug
}

/** `cycles-12` for a numbered cycle, `cycles-<slug>` otherwise. */
function cycleBranchName(cycle) {
  return `cycles-${branchSlug(cycle.number === '' ? cycle.name || cycle.id : cycle.number)}`
}

/** One turn is one bundle of queued tasks: `cycles-12-turn-3`. */
function turnBranchName(cycle, number) {
  // Git cannot hold both `cycles-12` and `cycles-12/3`: the slash makes the
  // first ref a directory. Keep the real cycle branch exact and suffix turns.
  return `${cycleBranchName(cycle)}-turn-${number}`
}

/** Worktree lives inside the repo so it travels with the workspace. */
function worktreePathFor(repoRoot, branch) {
  return join(repoRoot, '.worktrees', branch.replace(/[\\/]/g, '-'))
}

/** Keep the in-repo worktree directory out of git status without touching .gitignore. */
async function excludeWorktrees(repoRoot) {
  const relative = await gitSafe(repoRoot, ['rev-parse', '--git-path', 'info/exclude'])
  if (relative === '') return
  const excludePath = resolve(repoRoot, relative)
  try {
    const current = existsSync(excludePath) ? readFileSync(excludePath, 'utf8') : ''
    if (current.split(/\r?\n/).some(line => line.trim() === '.worktrees/')) return
    mkdirSync(dirname(excludePath), { recursive: true })
    writeFileSync(excludePath, `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}.worktrees/\n`)
  } catch {
    // The worktree still works; the human may see it as untracked.
  }
}

/** Base branch: configured, then origin/HEAD, then main/master, then current. */
async function detectBaseBranch(repo) {
  const remoteHead = await gitSafe(repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
  if (remoteHead !== '') return remoteHead.replace(/^origin\//, '')
  for (const candidate of ['main', 'master']) {
    if ((await gitSafe(repo, ['rev-parse', '--verify', candidate])) !== '') return candidate
  }
  return (await gitSafe(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])) || 'main'
}

/** Prefer the remote base ref when it exists, else the local branch. */
async function resolveBaseRef(repo, baseBranch) {
  const remote = await gitSafe(repo, ['rev-parse', '--verify', `origin/${baseBranch}`])
  return remote === '' ? baseBranch : `origin/${baseBranch}`
}

/** Validate one settings object; a bad value throws instead of being stored. */
export function normalizeConfig(input) {
  const rawBoards = Array.isArray(input.boards) ? input.boards : []
  const boards = rawBoards.map((board, index) => {
    const id = text(board?.id).trim() || `board-${index + 1}`
    const workspaces = Array.isArray(board?.workspaces) ? board.workspaces : []
    return {
      id,
      name: text(board?.name).trim() || id,
      workspaces: workspaces.map((workspace, workspaceIndex) => {
        const workspaceId = text(workspace?.id).trim() || `ws-${workspaceIndex + 1}`
        const path = text(workspace?.path).trim()
        if (path === '') throw new Error(`workspace "${workspaceId}" needs a directory`)
        return {
          id: workspaceId,
          name: text(workspace?.name).trim() || basename(path),
          path,
          baseBranch: text(workspace?.baseBranch).trim(),
        }
      }),
    }
  })
  const boardIds = new Set()
  const workspaceIds = new Set()
  for (const board of boards) {
    if (boardIds.has(board.id)) throw new Error(`board id "${board.id}" is used twice`)
    boardIds.add(board.id)
    for (const workspace of board.workspaces) {
      if (workspaceIds.has(workspace.id)) throw new Error(`workspace id "${workspace.id}" is used twice`)
      workspaceIds.add(workspace.id)
    }
  }
  return {
    boards,
    promptTemplate: text(input.promptTemplate),
  }
}

function loadConfig(rowConfig) {
  let stored = {}
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'))
    if (parsed !== null && typeof parsed === 'object') stored = parsed
  } catch {
    stored = {}
  }
  try {
    return { config: normalizeConfig({ ...DEFAULTS, ...rowConfig, ...stored }), error: '' }
  } catch (error) {
    // A hand-edited file must not stop the plugin from loading: run on defaults and say why.
    return { config: normalizeConfig({ ...DEFAULTS, ...rowConfig }), error: `config.json was ignored: ${message(error)}` }
  }
}

/**
 * @param ctx - host context with `webServer`.
 * @param rowConfig - optional defaults from the bundle patch row.
 */
export function apply(ctx, rowConfig = {}) {
  const loaded = loadConfig(rowConfig)
  let cfg = loaded.config
  let databasePromise
  let lastError = loaded.error

  // Realtime board push. Every write through the shared connection wakes the
  // SSE clients, so the UI never waits for its fallback poll.
  const subscribers = new Set<any>()
  let notifyTimer: ReturnType<typeof setTimeout> | null = null
  const notifyBoard = () => {
    if (notifyTimer !== null) return
    notifyTimer = setTimeout(() => {
      notifyTimer = null
      for (const res of subscribers) {
        try {
          res.write('data: changed\n\n')
        } catch {
          subscribers.delete(res)
        }
      }
    }, 50)
  }

  const db = () => {
    databasePromise ??= (async () => {
      const { DatabaseSync } = await import('node:sqlite')
      const database = new DatabaseSync(databasePath)
      database.exec(SCHEMA)
      // node:sqlite exposes no update hook; wrap run() so every write wakes the
      // SSE clients. Reads (get/all) pass through untouched.
      // shortcut: only prepare().run() writes notify; a runtime exec() write
      // would not, so call notifyBoard() there if one appears.
      const prepare = database.prepare.bind(database)
      database.prepare = ((sql: string) => {
        const statement = prepare(sql)
        const run = statement.run.bind(statement)
        statement.run = ((...args: unknown[]) => {
          const result = run(...(args as Parameters<typeof run>))
          notifyBoard()
          return result
        }) as typeof statement.run
        return statement
      }) as typeof database.prepare
      return database
    })()
    return databasePromise
  }

  const boardById = id => cfg.boards.find(board => board.id === id)

  const cycleById = async (id) => {
    const database = await db()
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
  }

  const projectById = async (id) => {
    const database = await db()
    return database.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  }

  /** Cycles belong to a board and may name a workspace; the task's workspace is the real one. */
  const workspaceForCycle = (cycle) => {
    const board = boardById(cycle.board_id)
    if (board === undefined) return undefined
    return board.workspaces.find(workspace => workspace.id === cycle.workspace_id)
  }

  const cycleForTask = async (task) => task.cycle_id === '' ? undefined : cycleById(task.cycle_id)

  const turnById = async (id) => {
    if (id === '') return undefined
    const database = await db()
    return database.prepare('SELECT * FROM turns WHERE id = ?').get(id)
  }

  const latestTurnForCycle = async (cycleId) => {
    const database = await db()
    return database.prepare('SELECT * FROM turns WHERE cycle_id = ? ORDER BY number DESC LIMIT 1').get(cycleId)
  }

  /** Keep the queue order stable: active work first, then priority, then age. */
  const resequenceCycle = (database, cycleId) => {
    const rows = database.prepare(`SELECT id FROM tasks
      WHERE cycle_id = ? AND status IN ('doing', 'in_review', 'blocked', 'todo')
      ORDER BY CASE status WHEN 'doing' THEN 0 WHEN 'in_review' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END,
        priority DESC, created_at ASC`).all(cycleId)
    rows.forEach((row, index) => {
      database.prepare('UPDATE tasks SET sequence = ? WHERE id = ?').run(index + 1, row.id)
    })
  }

  const workspaceOf = (task) => {
    const board = boardById(task.board_id)
    return board?.workspaces.find(workspace => workspace.id === task.workspace_id)
  }

  const workspaceOfTurn = (turn) => {
    const board = boardById(turn.board_id)
    return board?.workspaces.find(workspace => workspace.id === turn.workspace_id)
  }

  const buildPrompt = (task, workspace) => {
    const template = cfg.promptTemplate.trim() === '' ? DEFAULT_PROMPT : cfg.promptTemplate
    const comments = parseComments(task.comments)
    const commentText = comments.length === 0
      ? ''
      : `Comments:\n${comments.map(comment =>
        `- ${comment.author || 'Fashlight'}${comment.createdAt === '' ? '' : ` (${comment.createdAt})`}:\n${comment.body}`,
      ).join('\n\n')}`
    return template
      .replaceAll('{identifier}', task.identifier)
      .replaceAll('{title}', task.title)
      .replaceAll('{description}', task.description)
      .replaceAll('{comments}', commentText)
      .replaceAll('{url}', task.url)
      .replaceAll('{path}', workspace.path)
  }

  const notify = (input) => {
    const notifications = ctx.get('notifications')
    if (notifications === undefined) return undefined
    return notifications.push(input)
  }

  const taskLabel = task => task.identifier || task.id.slice(0, 8)

  const buildTaskPrompt = (task, turn, cycle, workspace) => {
    const base = buildPrompt(task, { ...workspace, path: turn.worktree_path })
    const note = turn.note.trim() === '' ? '(none yet)' : turn.note.trim()
    const integration = cycle.branch !== '' ? cycle.branch : (cycle.base_branch !== '' ? cycle.base_branch : 'main')
    return `${base}

Turn ${turn.number} of cycle ${cycle.name || cycle.number || cycle.id}.
Turn branch: ${turn.branch}
Integration branch: ${cycle.branch}
Base branch: ${cycle.base_branch}

Turn note (post-merge steps):
${note}

Git workflow:
- Work only on this task in the turn worktree above.
- Commit your changes with a message starting "${taskLabel(task)}: ".
- After committing, send a local pull request with git-appraise:
  git appraise request --target refs/heads/${integration} -m "${taskLabel(task)}: ${task.title}"
  If git-appraise is not installed, skip it and say so in the submit summary.
- Do not push.
- When done, call the fashlight_task tool with action "submit" and a short summary.
- Before submitting, update the turn note with anything that must run after this branch merges (migrations, version bumps, generated files) using fashlight_task action "note". Keep it short.
- If blocked, call fashlight_task with action "blocked" and the reason.`
  }

  const rejectionPrompt = (task, turn, cycle, reason) => {
    const base = turn.base_branch === '' ? (cycle.base_branch === '' ? 'main' : cycle.base_branch) : turn.base_branch
    const upstream = cycle.branch === '' ? `origin/${base}` : cycle.branch
    const target = cycle.branch === '' ? `refs/heads/${base}` : `refs/heads/${cycle.branch}`
    return `Review rejected for ${taskLabel(task)}: ${task.title}

Reason: ${reason}

Before editing, refresh the turn branch:
  git fetch || true
  git rebase ${upstream} || git merge ${upstream}

Resolve any conflicts. Then fix the reason, commit with a message starting "${taskLabel(task)}: ", update the turn note if the post-merge steps changed, send the local pull request again with:
  git appraise request --target ${target} -m "${taskLabel(task)}: ${task.title}"
and call fashlight_task with action "submit".`
  }

  const startTask = async (task, workspace, options: any = {}) => {
    if (task.status === 'pending_approval') throw new Error('Approve this task before starting it')
    if (workspace === undefined) throw new Error('this task has no workspace')
    if (workspace.path === '') throw new Error(`workspace "${workspace.name}" has no directory`)
    const database = await db()
    const turn = await turnById(task.turn_id)
    if (turn === undefined) throw new Error('Start working to create a turn first')
    const cycle = await cycleForTask(task)
    if (cycle === undefined) throw new Error('Start the cycle first')
    if (cycle.state !== 'active') throw new Error('Start the cycle first')
    if (turn.worktree_path === '' || !existsSync(turn.worktree_path)) {
      throw new Error('The turn worktree is missing; start working again')
    }
    const busy = database.prepare("SELECT id FROM tasks WHERE turn_id = ? AND status = 'doing' AND id <> ? LIMIT 1")
      .get(turn.id, task.id)
    if (busy !== undefined) throw new Error('Another task is already in progress in this turn')
    const dirty = await git(turn.worktree_path, ['status', '--porcelain'])
    if (dirty !== '') throw new Error('The turn worktree has uncommitted changes; commit or stash them first')
    const taskBase = await git(turn.worktree_path, ['rev-parse', 'HEAD'])
    const controller = ctx.get('sessionController')
    if (controller === undefined) throw new Error('Session creation is unavailable in this profile')
    const prompt = options.promptOverride ?? buildTaskPrompt(task, turn, cycle, workspace)
    const send = sessionId => controller.prompt({
      requestId: randomUUID(),
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: prompt }],
    }, new AbortController().signal)
    let sessionId = options.reuseSession === true ? task.session_id : undefined
    if (typeof sessionId === 'string' && sessionId !== '') {
      try {
        await send(sessionId)
      } catch {
        sessionId = undefined
      }
    }
    if (typeof sessionId !== 'string' || sessionId === '') {
      let created
      try {
        created = await controller.create(turn.dsh_workspace_id === ''
          ? { cwd: turn.worktree_path }
          : { workspaceId: turn.dsh_workspace_id })
      } catch {
        created = await controller.create({ cwd: turn.worktree_path })
      }
      sessionId = created.sessionId
      await send(sessionId)
    }
    database.prepare("UPDATE tasks SET status = 'doing', session_id = ?, branch = ?, base_sha = ?, last_error = '', updated_at = ? WHERE id = ?")
      .run(sessionId, turn.branch, taskBase, new Date().toISOString(), task.id)
    database.prepare("UPDATE turns SET state = 'working', last_error = '' WHERE id = ? AND state <> 'working'").run(turn.id)
    if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
    return sessionId
  }

  const assign = async (taskId, workspaceId) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId)
    if (task === undefined) throw new Error('task not found')
    const board = boardById(task.board_id)
    const workspace = board?.workspaces.find(candidate => candidate.id === workspaceId)
    if (workspace === undefined) throw new Error('unknown workspace')
    // A task already in a turn has a worktree in its old workspace; moving it
    // would leave that turn half in one repo and half in another.
    if (task.turn_id !== '') throw new Error('This task is already in a turn; finish or archive it before changing its workspace')
    // A queued task stays queued. Only a task that had no workspace yet goes
    // through the approval gate.
    const status = task.status === 'unassigned' || task.status === 'backlog' ? 'pending_approval' : task.status
    database.prepare("UPDATE tasks SET workspace_id = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(workspaceId, status, new Date().toISOString(), taskId)
  }

  /** Projects group issues inside one board; they exist only in this database. */
  const createProject = async (input) => {
    const name = text(input?.name).trim()
    if (name === '') throw new Error('Enter a project name')
    const boardId = text(input?.boardId).trim() || cfg.boards[0]?.id || ''
    if (boardById(boardId) === undefined) throw new Error('Choose a board')
    const database = await db()
    const id = `prj-${randomUUID().slice(0, 8)}`
    database.prepare('INSERT INTO projects (id, board_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, boardId, name, text(input?.description), new Date().toISOString())
    return database.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  }

  const updateProject = async (input) => {
    const id = text(input?.id)
    const database = await db()
    const project = database.prepare('SELECT * FROM projects WHERE id = ?').get(id)
    if (project === undefined) throw new Error('project not found')
    const name = text(input?.name).trim()
    if (name === '') throw new Error('Enter a project name')
    database.prepare('UPDATE projects SET name = ?, description = ? WHERE id = ?')
      .run(name, input?.description === undefined ? project.description : text(input.description), id)
    return database.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  }

  /** Remove a project and keep its issues, now unfiled. */
  const removeProject = async (id) => {
    const database = await db()
    const project = database.prepare('SELECT * FROM projects WHERE id = ?').get(text(id))
    if (project === undefined) throw new Error('project not found')
    database.prepare("UPDATE tasks SET project_id = '' WHERE project_id = ?").run(project.id)
    database.prepare('DELETE FROM projects WHERE id = ?').run(project.id)
    return { id: project.id }
  }

  const createCycle = async (input) => {
    const name = text(input?.name).trim()
    if (name === '') throw new Error('Enter a cycle name')
    const boardId = text(input?.boardId).trim() || cfg.boards[0]?.id || ''
    const board = boardById(boardId)
    if (board === undefined) throw new Error('Choose a board')
    const database = await db()
    const startsAt = text(input?.startsAt)
    const endsAt = text(input?.endsAt)
    if (startsAt !== '' && endsAt !== '' && endsAt.slice(0, 10) < startsAt.slice(0, 10)) {
      throw new Error('The end date must be on or after the start date')
    }
    const workspaceId = text(input?.workspaceId)
    if (workspaceId !== '' && !board.workspaces.some(workspace => workspace.id === workspaceId)) {
      throw new Error('unknown workspace')
    }
    const id = `cyc-${randomUUID().slice(0, 8)}`
    database.prepare(`INSERT INTO cycles (id, board_id, workspace_id, name, starts_at, ends_at, state)
      VALUES (?, ?, ?, ?, ?, ?, 'idle')`).run(id, boardId, workspaceId, name, startsAt, endsAt)
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
  }

  const removeCycle = async (id) => {
    const database = await db()
    const cycle = database.prepare('SELECT * FROM cycles WHERE id = ?').get(text(id))
    if (cycle === undefined) throw new Error('cycle not found')
    const busy = database.prepare("SELECT COUNT(*) AS value FROM tasks WHERE cycle_id = ? AND status IN ('doing', 'in_review')").get(cycle.id)
    if (Number(busy?.value ?? 0) > 0) throw new Error('Finish or reject the tasks in review first')
    database.prepare("UPDATE tasks SET cycle_id = '', cycle_name = '', cycle_number = '', cycle_starts_at = '', cycle_ends_at = '' WHERE cycle_id = ?").run(cycle.id)
    database.prepare('DELETE FROM cycles WHERE id = ?').run(cycle.id)
    return { id: cycle.id }
  }

  const addBoard = (input) => {
    const name = text(input?.name).trim() || 'Board'
    const id = `board-${randomUUID().slice(0, 8)}`
    return saveConfig({ boards: [...cfg.boards, { id, name, workspaces: [] }] })
  }

  const saveBoard = (input) => {
    const id = text(input?.id)
    const board = boardById(id)
    if (board === undefined) throw new Error('Board not found')
    const next = {
      ...board,
      name: text(input?.name).trim() || board.name,
      workspaces: Array.isArray(input?.workspaces) ? input.workspaces : board.workspaces,
    }
    return saveConfig({ boards: cfg.boards.map(candidate => candidate.id === id ? next : candidate) })
  }

  const removeBoard = async (id) => {
    const boardId = text(id)
    const board = boardById(boardId)
    if (board === undefined) throw new Error('Board not found')
    const database = await db()
    database.prepare('DELETE FROM tasks WHERE board_id = ?').run(boardId)
    database.prepare('DELETE FROM cycles WHERE board_id = ?').run(boardId)
    database.prepare('DELETE FROM milestones WHERE board_id = ?').run(boardId)
    database.prepare('DELETE FROM projects WHERE board_id = ?').run(boardId)
    return saveConfig({ boards: cfg.boards.filter(candidate => candidate.id !== boardId) })
  }

  const addWorkspace = async (input) => {
    const boardId = text(input?.boardId).trim() || cfg.boards[0]?.id || ''
    const board = boardById(boardId)
    if (board === undefined) throw new Error('Board not found')
    const workspaceInput = input?.workspace ?? input
    const path = text(workspaceInput?.path).trim()
    if (path === '') throw new Error('Choose a directory')
    if ((await gitSafe(path, ['rev-parse', '--show-toplevel'])) === '') {
      throw new Error(`"${path}" is not a git repository`)
    }
    if (board.workspaces.some(workspace => workspace.path === path)) {
      throw new Error('That directory is already a workspace on this board')
    }
    const workspace = {
      id: `ws-${randomUUID().slice(0, 8)}`,
      name: text(workspaceInput?.name).trim() || basename(path),
      path,
      baseBranch: text(workspaceInput?.baseBranch).trim(),
    }
    return saveConfig({
      boards: cfg.boards.map(candidate => candidate.id === boardId
        ? { ...candidate, workspaces: [...candidate.workspaces, workspace] }
        : candidate),
    })
  }

  const removeWorkspace = (input) => {
    const id = text(input?.id)
    const boardId = text(input?.boardId)
    const board = boardId === ''
      ? cfg.boards.find(candidate => candidate.workspaces.some(workspace => workspace.id === id))
      : boardById(boardId)
    if (board === undefined) throw new Error('Workspace not found')
    return saveConfig({
      boards: cfg.boards.map(candidate => candidate.id === board.id
        ? { ...candidate, workspaces: candidate.workspaces.filter(workspace => workspace.id !== id) }
        : candidate),
    })
  }

  const board = async () => {
    const database = await db()
    const tasks = database.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all()
    const cycles = database.prepare('SELECT * FROM cycles ORDER BY starts_at DESC').all().map(cycle => ({
      id: cycle.id,
      boardId: cycle.board_id,
      workspaceId: cycle.workspace_id,
      projectId: cycle.project_id,
      name: cycle.name,
      number: cycle.number,
      startsAt: cycle.starts_at,
      endsAt: cycle.ends_at,
      state: cycle.state,
      branch: cycle.branch,
      worktreePath: cycle.worktree_path,
      baseBranch: cycle.base_branch,
      baseSha: cycle.base_sha,
      startedAt: cycle.started_at,
      closedAt: cycle.closed_at,
      lastError: cycle.last_error,
    }))
    const milestones = database.prepare('SELECT * FROM milestones ORDER BY target_date').all().map(milestone => ({
      id: milestone.id,
      boardId: milestone.board_id,
      projectId: milestone.project_id,
      name: milestone.name,
      targetDate: milestone.target_date,
    }))
    const turns = database.prepare('SELECT * FROM turns ORDER BY number DESC').all().map(turn => ({
      id: turn.id,
      boardId: turn.board_id,
      cycleId: turn.cycle_id,
      workspaceId: turn.workspace_id,
      number: turn.number,
      note: turn.note,
      branch: turn.branch,
      worktreePath: turn.worktree_path,
      baseBranch: turn.base_branch,
      baseSha: turn.base_sha,
      state: turn.state,
      startedAt: turn.started_at,
      finishedAt: turn.finished_at,
      lastError: turn.last_error,
    }))
    const projects = database.prepare('SELECT * FROM projects ORDER BY name').all().map(project => ({
      id: project.id,
      boardId: project.board_id,
      name: project.name,
      description: project.description,
    }))
    const boards = cfg.boards.map(board => ({
      id: board.id,
      name: board.name,
      workspaces: board.workspaces,
    }))
    return {
      tasks: tasks.map(task => ({
        ...task,
        comments: parseComments(task.comments),
        labels: parseLabels(task.labels),
        workspaceName: workspaceOf(task)?.name ?? '',
        boardName: boardById(task.board_id)?.name ?? '',
      })),
      cycles,
      turns,
      milestones,
      boards,
      projects,
      workspaces: cfg.boards[0]?.workspaces ?? [],
      config: {
        promptTemplate: cfg.promptTemplate,
      },
      lastError,
    }
  }

  const move = async (id, status) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(id)
    if (task === undefined) throw new Error('task not found')
    if (status === 'doing') {
      await startTask(task, workspaceOf(task), { reuseSession: task.status === 'blocked' })
      return
    }
    const now = new Date().toISOString()
    if (status === 'done') {
      database.prepare("UPDATE tasks SET status = 'done', review_state = 'approved', reviewed_at = ?, updated_at = ? WHERE id = ?")
        .run(now, now, id)
      await finishTurnIfDone(task.turn_id)
      return
    }
    database.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
  }

  /** Create an issue in this board; everything is stored in the local database. */
  const createTask = async (input) => {
    const title = text(input?.title).trim()
    if (title === '') throw new Error('Enter an issue title')
    const boardId = text(input?.boardId).trim() || cfg.boards[0]?.id || ''
    const board = boardById(boardId)
    if (board === undefined) throw new Error('Choose a board')
    const workspaceId = text(input?.workspaceId)
    const workspace = board.workspaces.find(candidate => candidate.id === workspaceId)
    if (workspace === undefined) throw new Error('Choose a workspace')
    const database = await db()
    const now = new Date().toISOString()
    const projectId = text(input?.projectId)
    if (projectId !== '') {
      const project = database.prepare('SELECT * FROM projects WHERE id = ?').get(projectId)
      if (project === undefined) throw new Error('project not found')
      if (project.board_id !== boardId) throw new Error('That project belongs to another board')
    }
    const cycle = input?.cycle ?? {}
    const milestone = input?.milestone ?? {}
    const cycleId = text(cycle.id)
    if (cycleId !== '') {
      const existingCycle = await cycleById(cycleId)
      if (existingCycle === undefined) throw new Error('cycle not found')
      if (existingCycle.board_id !== boardId) throw new Error('That cycle belongs to another board')
    }
    const max = database.prepare('SELECT COALESCE(MAX(sequence), 0) AS value FROM tasks WHERE cycle_id = ?').get(cycleId)?.value ?? 0
    const row = database.prepare("SELECT value FROM meta WHERE key = 'identifier'").get()
    const next = (Number(row?.value) || 0) + 1
    database.prepare("INSERT INTO meta (key, value) VALUES ('identifier', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(next))
    const id = randomUUID()
    database.prepare(`INSERT INTO tasks
      (id, board_id, identifier, title, description, comments, labels, state_id, state_name, state_type, project_id, workspace_id, status, source, cycle_id, cycle_name, cycle_number, cycle_starts_at, cycle_ends_at, milestone_id, milestone_name, milestone_target_date, priority, estimate, sequence, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id,
      boardId,
      `F-${next}`,
      title,
      text(input?.description),
      '[]',
      JSON.stringify((Array.isArray(input?.labels) ? input.labels : []).map(label => text(label).trim()).filter(label => label !== '')),
      '',
      'Todo',
      'unstarted',
      projectId,
      workspace.id,
      'pending_approval',
      cycleId,
      text(cycle.name),
      text(cycle.number),
      text(cycle.startsAt),
      text(cycle.endsAt),
      text(milestone.id),
      text(milestone.name),
      text(milestone.targetDate),
      Number(input?.priority) || 0,
      Number(input?.estimate) || 0,
      Number(max) + 1,
      now,
      now,
    )
    if (cycleId !== '') resequenceCycle(database, cycleId)
    return id
  }

  const notifyReview = (task) => {
    const notifications = ctx.get('notifications')
    if (notifications === undefined) return
    const id = `fashlight-review-${task.id}`
    notifications.push({
      id,
      title: `${task.identifier || task.title} · ready for review`,
      body: task.diff_stat === '' ? 'The agent submitted this task.' : task.diff_stat,
      kind: 'fashlight',
      source: 'dsh-fashlight',
      actions: [{ id: 'open-review', label: 'Open review' }],
    })
    notifications.onAction(id, async (actionId) => {
      if (actionId === 'open-review') return { panel: 'fashlight' }
    })
  }

  const notifyBlocked = (task, reason) => {
    const notifications = ctx.get('notifications')
    if (notifications === undefined) return
    const id = `fashlight-blocked-${task.id}`
    notifications.push({
      id,
      title: `${task.identifier || task.title} · blocked`,
      body: reason,
      kind: 'fashlight',
      source: 'dsh-fashlight',
      actions: [{ id: 'open-review', label: 'Open board' }],
    })
    notifications.onAction(id, async (actionId) => {
      if (actionId === 'open-review') return { panel: 'fashlight' }
    })
  }

  /** The git root for a workspace, with a message that names the bad path. */
  const repoRootOf = async (workspace) => {
    const root = await gitSafe(workspace.path, ['rev-parse', '--show-toplevel'])
    if (root === '') throw new Error(`Workspace "${workspace.name}" is not a git repository: ${workspace.path}`)
    return root
  }

  /** Mark a cycle active on first use; there is no manual start button. */
  const ensureCycleStarted = async (cycleId, fallbackWorkspace) => {
    const database = await db()
    const cycle = database.prepare('SELECT * FROM cycles WHERE id = ?').get(text(cycleId))
    if (cycle === undefined) throw new Error('cycle not found')
    if (cycle.state === 'active') {
      const branch = cycleBranchName(cycle)
      if (cycle.branch !== branch) {
        database.prepare('UPDATE cycles SET branch = ? WHERE id = ?').run(branch, cycle.id)
        return database.prepare('SELECT * FROM cycles WHERE id = ?').get(cycle.id)
      }
      return cycle
    }
    if (cycle.state === 'closed') throw new Error('This cycle is closed')
    const workspace = workspaceForCycle(cycle) ?? fallbackWorkspace
    if (workspace === undefined) throw new Error('This cycle has no workspace; add one to the board first')
    const active = database.prepare("SELECT * FROM cycles WHERE board_id = ? AND state = 'active' AND id <> ? LIMIT 1")
      .get(cycle.board_id, cycle.id)
    if (active !== undefined) throw new Error(`Close cycle "${active.name || active.id}" first`)
    const repoRoot = await repoRootOf(workspace)
    const baseBranch = workspace.baseBranch === '' ? await detectBaseBranch(repoRoot) : workspace.baseBranch
    await gitSafe(repoRoot, ['fetch', '--prune'])
    const baseRef = await resolveBaseRef(repoRoot, baseBranch)
    const baseSha = await git(repoRoot, ['rev-parse', baseRef])
    const branch = cycleBranchName(cycle)
    database.prepare(`UPDATE cycles SET
      state = 'active', branch = ?, workspace_id = ?, worktree_path = '', dsh_workspace_id = '',
      base_branch = ?, base_sha = ?, started_at = ?, last_error = ''
      WHERE id = ?`).run(
      branch,
      workspace.id,
      baseBranch,
      baseSha,
      new Date().toISOString(),
      cycle.id,
    )
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(cycle.id)
  }

  /**
   * Start one turn: fetch the repo, branch the turn from the latest cycle
   * branch (or origin), create its worktree, and start the first queued task.
   */
  const startWorking = async (input) => {
    const database = await db()
    const cycleId = text(input?.cycleId)
    const cycle = cycleId === '' ? undefined : await cycleById(cycleId)
    if (cycle === undefined) throw new Error('Choose a cycle')
    if (cycle.state === 'closed') throw new Error('This cycle is closed')
    const pending = database.prepare("SELECT id FROM tasks WHERE cycle_id = ? AND status IN ('doing', 'in_review', 'blocked') LIMIT 1").get(cycle.id)
    if (pending !== undefined) throw new Error('Review the previous turn before starting a new one')
    const working = database.prepare("SELECT id FROM turns WHERE cycle_id = ? AND state = 'working' LIMIT 1").get(cycle.id)
    if (working !== undefined) throw new Error('A turn is already working in this cycle')
    const latest = await latestTurnForCycle(cycle.id)
    if (latest?.state === 'blocked') {
      const next = database.prepare("SELECT * FROM tasks WHERE turn_id = ? AND status = 'todo' ORDER BY sequence ASC, priority DESC, created_at ASC LIMIT 1").get(latest.id)
      if (next !== undefined) {
        database.prepare("UPDATE turns SET state = 'working', last_error = '' WHERE id = ?").run(latest.id)
        try {
          await startTask(next, workspaceOf(next) ?? workspaceForCycle(cycle))
        } catch (error) {
          database.prepare("UPDATE turns SET state = 'blocked', last_error = ? WHERE id = ?").run(message(error), latest.id)
          throw error
        }
        return database.prepare('SELECT * FROM turns WHERE id = ?').get(latest.id)
      }
    }
    const taskId = text(input?.taskId)
    const taskIds = Array.isArray(input?.taskIds)
      ? [...new Set(input.taskIds.map(id => text(id)).filter(id => id !== ''))]
      : []
    let queue
    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(', ')
      queue = database.prepare(`SELECT * FROM tasks
        WHERE id IN (${placeholders}) AND cycle_id = ? AND status = 'todo'
          AND archived_at = '' AND workspace_id <> '' AND turn_id = ''
        ORDER BY sequence ASC, priority DESC, created_at ASC`).all(...taskIds, cycle.id)
      if (queue.length !== taskIds.length) throw new Error('Some selected tasks are not queued in this cycle')
    } else if (taskId !== '') {
      queue = database.prepare("SELECT * FROM tasks WHERE id = ? AND status = 'todo' AND workspace_id <> '' AND turn_id = ''").all(taskId)
    } else {
      queue = database.prepare("SELECT * FROM tasks WHERE cycle_id = ? AND status = 'todo' AND archived_at = '' AND workspace_id <> '' AND turn_id = '' ORDER BY sequence ASC, priority DESC, created_at ASC").all(cycle.id)
    }
    if (queue.length === 0) throw new Error('No queued task to start')
    // One turn runs in one worktree, so a bundle must stay in one workspace;
    // without a bundle, start only the first task's workspace.
    const workspaceIds = new Set(queue.map(task => task.workspace_id))
    if (workspaceIds.size > 1) throw new Error('A turn runs in one workspace; select tasks from one workspace')
    const workspace = workspaceOf(queue[0]) ?? workspaceForCycle(cycle)
    if (workspace === undefined) throw new Error('No workspace links this cycle')
    const turnQueue = taskIds.length > 0 ? queue : queue.filter(task => task.workspace_id === workspace.id)
    if (turnQueue.length === 0) throw new Error('No queued task for this workspace')
    const started = await ensureCycleStarted(cycle.id, workspace)
    const repoRoot = await repoRootOf(workspace)
    await gitSafe(repoRoot, ['fetch', '--prune'])
    const baseBranch = workspace.baseBranch === '' ? await detectBaseBranch(repoRoot) : workspace.baseBranch
    const integration = started.branch
    const remoteRef = await resolveBaseRef(repoRoot, baseBranch)
    const integrationExists = (await gitSafe(repoRoot, ['rev-parse', '--verify', `refs/heads/${integration}`])) !== ''
    if (integrationExists) {
      // Fast-forward an untouched cycle branch to the latest origin before branching.
      try {
        await git(repoRoot, ['merge-base', '--is-ancestor', integration, remoteRef])
        await git(repoRoot, ['update-ref', `refs/heads/${integration}`, remoteRef])
      } catch {
        // The cycle branch has its own commits; keep them.
      }
    }
    const baseRef = integrationExists ? integration : remoteRef
    const baseSha = await git(repoRoot, ['rev-parse', baseRef])
    // git-appraise targets the integration ref; create it at the base so the
    // first turn can request a review before the turn finishes.
    if (!integrationExists) {
      await git(repoRoot, ['update-ref', `refs/heads/${integration}`, baseSha])
    }
    // The first turn fixes the cycle's primary workspace, so Merge cycle and
    // the cycle header point at a repo that actually has the branch.
    if (started.workspace_id !== workspace.id && latest === undefined) {
      database.prepare('UPDATE cycles SET workspace_id = ?, base_branch = ?, base_sha = ? WHERE id = ?')
        .run(workspace.id, baseBranch, baseSha, cycle.id)
    }
    const number = Number(database.prepare('SELECT COALESCE(MAX(number), 0) AS value FROM turns WHERE cycle_id = ?').get(cycle.id)?.value ?? 0) + 1
    const branch = turnBranchName(started, number)
    const worktreePath = worktreePathFor(repoRoot, branch)
    mkdirSync(dirname(worktreePath), { recursive: true })
    await gitSafe(repoRoot, ['worktree', 'prune'])
    await excludeWorktrees(repoRoot)
    const hasWorktree = existsSync(worktreePath)
      && (await gitSafe(worktreePath, ['rev-parse', '--is-inside-work-tree'])) === 'true'
    if (!hasWorktree) {
      const branchExists = (await gitSafe(repoRoot, ['rev-parse', '--verify', `refs/heads/${branch}`])) !== ''
      if (branchExists) {
        await git(repoRoot, ['worktree', 'add', worktreePath, branch])
        try {
          await git(worktreePath, ['rebase', baseRef])
        } catch (error) {
          await gitSafe(worktreePath, ['rebase', '--abort'])
          await gitSafe(repoRoot, ['worktree', 'remove', '--force', worktreePath])
          throw new Error(`Turn branch rebase failed: ${message(error)}`)
        }
      } else {
        await git(repoRoot, ['worktree', 'add', '-b', branch, worktreePath, baseRef])
        // Start the turn on the latest origin, replaying the cycle's own
        // commits on top. A conflict blocks the turn instead of starting stale.
        if (integrationExists) {
          try {
            await git(worktreePath, ['rebase', remoteRef])
          } catch (error) {
            await gitSafe(worktreePath, ['rebase', '--abort'])
            await gitSafe(repoRoot, ['worktree', 'remove', '--force', worktreePath])
            await gitSafe(repoRoot, ['branch', '-D', branch])
            throw new Error(`Turn branch rebase failed: ${message(error)}`)
          }
        }
      }
    }
    const registry = ctx.get('workspaceRegistry')
    let dshWorkspaceId = ''
    if (registry !== undefined) {
      try {
        const registered = await registry.create(worktreePath, `${workspace.name} · ${branch}`)
        dshWorkspaceId = registered.id
      } catch {
        // The worktree still works without a registered workspace.
      }
    }
    const id = randomUUID()
    const now = new Date().toISOString()
    database.prepare(`INSERT INTO turns
      (id, board_id, cycle_id, workspace_id, number, note, branch, worktree_path, dsh_workspace_id, base_branch, base_sha, state, started_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'working', ?)`).run(
      id,
      cycle.board_id,
      cycle.id,
      workspace.id,
      number,
      text(input?.note).trim(),
      branch,
      worktreePath,
      dshWorkspaceId,
      baseBranch,
      baseSha,
      now,
    )
    for (const task of turnQueue) {
      database.prepare('UPDATE tasks SET turn_id = ?, updated_at = ? WHERE id = ?').run(id, now, task.id)
    }
    database.prepare('UPDATE cycles SET worktree_path = ?, base_sha = ? WHERE id = ?').run(worktreePath, baseSha, cycle.id)
    const first = database.prepare('SELECT * FROM tasks WHERE id = ?').get(turnQueue[0].id)
    try {
      await startTask(first, workspace)
    } catch (error) {
      database.prepare("UPDATE turns SET state = 'blocked', last_error = ? WHERE id = ?").run(message(error), id)
      throw error
    }
    return database.prepare('SELECT * FROM turns WHERE id = ?').get(id)
  }

  const saveTurnNote = async (turnId, note) => {
    const database = await db()
    const turn = await turnById(text(turnId))
    if (turn === undefined) throw new Error('turn not found')
    database.prepare('UPDATE turns SET note = ? WHERE id = ?').run(text(note), turn.id)
    return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
  }

  /** Stop the turn from starting its next queued task; the running task still finishes. */
  const pauseTurn = async (turnId) => {
    const database = await db()
    const turn = await turnById(text(turnId))
    if (turn === undefined) throw new Error('turn not found')
    if (turn.state !== 'working') throw new Error('only a working turn can be paused')
    database.prepare("UPDATE turns SET state = 'paused' WHERE id = ?").run(turn.id)
    return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
  }

  /** Continue a paused turn: start the next queued task, or publish when none is left. */
  const resumeTurn = async (turnId) => {
    const database = await db()
    const turn = await turnById(text(turnId))
    if (turn === undefined) throw new Error('turn not found')
    if (turn.state !== 'paused') throw new Error('only a paused turn can be resumed')
    database.prepare("UPDATE turns SET state = 'working', last_error = '' WHERE id = ?").run(turn.id)
    const doing = database.prepare("SELECT id FROM tasks WHERE turn_id = ? AND status = 'doing' LIMIT 1").get(turn.id)
    if (doing !== undefined) return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
    const next = database.prepare("SELECT * FROM tasks WHERE turn_id = ? AND status = 'todo' ORDER BY sequence ASC, priority DESC, created_at ASC LIMIT 1").get(turn.id)
    if (next !== undefined) {
      try {
        await startTask(next, workspaceOf(next))
      } catch (error) {
        database.prepare("UPDATE turns SET state = 'blocked', last_error = ? WHERE id = ?").run(message(error), turn.id)
        throw error
      }
      return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
    }
    const blocked = database.prepare("SELECT id FROM tasks WHERE turn_id = ? AND status = 'blocked' LIMIT 1").get(turn.id)
    if (blocked !== undefined) {
      database.prepare("UPDATE turns SET state = 'blocked' WHERE id = ?").run(turn.id)
      return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
    }
    await finishTurn(turn)
    return database.prepare('SELECT * FROM turns WHERE id = ?').get(turn.id)
  }

  const mergeCycle = async (cycleId) => {
    const database = await db()
    const cycle = database.prepare('SELECT * FROM cycles WHERE id = ?').get(text(cycleId))
    if (cycle === undefined) throw new Error('cycle not found')
    if (cycle.branch === '') throw new Error('Start the cycle first')
    const busy = database.prepare("SELECT COUNT(*) AS value FROM tasks WHERE cycle_id = ? AND status = 'doing'").get(cycle.id)
    if (Number(busy?.value ?? 0) > 0) throw new Error('Wait for the running task to finish first')
    const workspace = workspaceForCycle(cycle)
    if (workspace === undefined) throw new Error('No workspace links this cycle')
    const repoRoot = await repoRootOf(workspace)
    const current = await git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])
    if (current !== cycle.base_branch) {
      throw new Error(`Checkout ${cycle.base_branch} in ${repoRoot} before merging`)
    }
    const dirty = await git(repoRoot, ['status', '--porcelain'])
    if (dirty !== '') throw new Error('Commit or stash changes in the base checkout first')
    try {
      await git(repoRoot, ['merge', '--no-ff', cycle.branch, '-m', `Merge ${cycle.branch}`])
    } catch (error) {
      await gitSafe(repoRoot, ['merge', '--abort'])
      database.prepare("UPDATE cycles SET state = 'blocked', last_error = ? WHERE id = ?")
        .run(message(error), cycle.id)
      throw error
    }
    database.prepare("UPDATE cycles SET state = 'closed', closed_at = ?, last_error = '' WHERE id = ?")
      .run(new Date().toISOString(), cycle.id)
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(cycle.id)
  }

  const closeCycle = async (cycleId) => {
    const id = text(cycleId)
    if (id === '') throw new Error('Choose a cycle')
    const database = await db()
    const cycle = database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
    if (cycle === undefined) throw new Error('cycle not found')
    const busy = database.prepare("SELECT COUNT(*) AS value FROM tasks WHERE cycle_id = ? AND status IN ('doing', 'in_review')").get(id)
    if (Number(busy?.value ?? 0) > 0) throw new Error('Finish or reject the tasks in review first')
    database.prepare("UPDATE cycles SET state = 'closed', closed_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id)
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
  }

  /** Edit a cycle's name and window; the git side is untouched. */
  const updateCycle = async (input) => {
    const id = text(input?.id)
    if (id === '') throw new Error('Choose a cycle')
    const database = await db()
    const cycle = database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
    if (cycle === undefined) throw new Error('cycle not found')
    const name = text(input?.name).trim()
    if (name === '') throw new Error('Enter a cycle name')
    // The date input sends YYYY-MM-DD; keep the cycle's original time of day.
    const withTime = (value, existing) => value === ''
      ? ''
      : (value.length === 10 && existing.length > 10 ? `${value}${existing.slice(10)}` : value)
    const startsAt = withTime(text(input?.startsAt), cycle.starts_at)
    const endsAt = withTime(text(input?.endsAt), cycle.ends_at)
    if (startsAt !== '' && endsAt !== '' && endsAt.slice(0, 10) < startsAt.slice(0, 10)) {
      throw new Error('The end date must be on or after the start date')
    }
    database.prepare('UPDATE cycles SET name = ?, starts_at = ?, ends_at = ? WHERE id = ?')
      .run(name, startsAt, endsAt, id)
    database.prepare('UPDATE tasks SET cycle_name = ?, cycle_starts_at = ?, cycle_ends_at = ? WHERE cycle_id = ?')
      .run(name, startsAt, endsAt, id)
    return database.prepare('SELECT * FROM cycles WHERE id = ?').get(id)
  }

  /** Edit a task's points, milestone, and cycle. */
  const updateTaskFields = async (input) => {
    const id = text(input?.id)
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(id)
    if (task === undefined) throw new Error('task not found')
    const estimate = Math.round(Number(input?.estimate ?? task.estimate ?? 0))
    if (!Number.isFinite(estimate) || estimate < 0) throw new Error('Points must be zero or more')
    const milestone = input?.milestone ?? {
      id: task.milestone_id,
      name: task.milestone_name,
      targetDate: task.milestone_target_date,
    }
    const milestoneId = text(milestone.id)
    let cycle = {
      id: task.cycle_id,
      name: task.cycle_name,
      number: task.cycle_number,
      startsAt: task.cycle_starts_at,
      endsAt: task.cycle_ends_at,
    }
    if (input?.cycle !== undefined) {
      const cycleId = text(input.cycle.id)
      if (cycleId === '') {
        cycle = { id: '', name: '', number: '', startsAt: '', endsAt: '' }
      } else {
        const row = database.prepare('SELECT * FROM cycles WHERE id = ?').get(cycleId)
        if (row === undefined) throw new Error('cycle not found')
        if (row.board_id !== task.board_id) throw new Error('That cycle belongs to another board')
        cycle = { id: row.id, name: row.name, number: row.number, startsAt: row.starts_at, endsAt: row.ends_at }
      }
    }
    database.prepare(`UPDATE tasks SET estimate = ?, milestone_id = ?, milestone_name = ?, milestone_target_date = ?,
      cycle_id = ?, cycle_name = ?, cycle_number = ?, cycle_starts_at = ?, cycle_ends_at = ?, updated_at = ? WHERE id = ?`)
      .run(
        estimate,
        milestoneId,
        text(milestone.name),
        text(milestone.targetDate),
        cycle.id,
        cycle.name,
        cycle.number,
        cycle.startsAt,
        cycle.endsAt,
        new Date().toISOString(),
        id,
      )
    if (cycle.id !== task.cycle_id) {
      if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
      if (cycle.id !== '') resequenceCycle(database, cycle.id)
    }
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(id)
  }

  const clearDone = async (boardId) => {
    const database = await db()
    const id = text(boardId)
    const now = new Date().toISOString()
    const result = id === ''
      ? database.prepare("UPDATE tasks SET archived_at = ?, updated_at = ? WHERE status = 'done' AND archived_at = ''").run(now, now)
      : database.prepare("UPDATE tasks SET archived_at = ?, updated_at = ? WHERE status = 'done' AND archived_at = '' AND board_id = ?").run(now, now, id)
    return { archived: Number(result.changes) }
  }

  const approveTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    const now = new Date().toISOString()
    if (task.status === 'pending_approval') {
      database.prepare("UPDATE tasks SET status = 'todo', review_state = 'approved_to_work', reviewed_at = ?, last_error = '', updated_at = ? WHERE id = ?")
        .run(now, now, task.id)
      if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
      return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
    }
    if (task.status !== 'in_review') throw new Error('task is not in review')
    database.prepare("UPDATE tasks SET status = 'done', review_state = 'approved', reviewed_at = ?, last_error = '', updated_at = ? WHERE id = ?")
      .run(now, now, task.id)
    if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
    await finishTurnIfDone(task.turn_id)
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  /** A turn is done when every task in it is done or canceled. */
  const finishTurnIfDone = async (turnId) => {
    if (turnId === '') return
    const database = await db()
    const pending = database.prepare("SELECT COUNT(*) AS value FROM tasks WHERE turn_id = ? AND status NOT IN ('done', 'canceled')").get(turnId)
    if (Number(pending?.value ?? 0) > 0) return
    database.prepare("UPDATE turns SET state = 'done', finished_at = ?, last_error = '' WHERE id = ? AND state <> 'done'")
      .run(new Date().toISOString(), turnId)
  }

  const unapproveTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    const now = new Date().toISOString()
    // A blocked task can go back to the approval queue; its turn keeps the row.
    if (task.status === 'blocked') {
      database.prepare("UPDATE tasks SET status = 'pending_approval', review_state = 'none', reviewed_at = '', updated_at = ? WHERE id = ?")
        .run(now, task.id)
      if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
      // Close the turn when this was its last active task, so the cycle can start again.
      if (task.turn_id !== '') {
        const active = database.prepare("SELECT COUNT(*) AS value FROM tasks WHERE turn_id = ? AND status IN ('doing', 'in_review', 'blocked', 'todo')").get(task.turn_id)
        if (Number(active?.value ?? 0) === 0) {
          database.prepare("UPDATE turns SET state = 'done', finished_at = ? WHERE id = ?").run(now, task.turn_id)
        }
      }
      return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
    }
    if (task.status !== 'todo') throw new Error('Only a queued or blocked task can go back to review')
    if (task.turn_id !== '') throw new Error('This task is already part of a turn')
    database.prepare("UPDATE tasks SET status = 'pending_approval', review_state = 'none', reviewed_at = '', updated_at = ? WHERE id = ?")
      .run(now, task.id)
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  const rejectTask = async (id, reason) => {
    const textReason = text(reason).trim()
    if (textReason === '') throw new Error('Enter a rejection reason')
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    if (task.status !== 'in_review') throw new Error('task is not in review')
    const cycle = await cycleForTask(task)
    if (cycle === undefined) throw new Error('No cycle for this task')
    const turn = await turnById(task.turn_id)
    if (turn === undefined) throw new Error('No turn for this task')
    const workspace = workspaceOf(task) ?? workspaceForCycle(cycle)
    if (workspace === undefined) throw new Error('No workspace links this cycle')
    const now = new Date().toISOString()
    database.prepare("UPDATE tasks SET status = 'doing', review_state = 'rejected', review_reason = ?, reviewed_at = ?, last_error = '', updated_at = ? WHERE id = ?")
      .run(textReason, now, now, task.id)
    if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
    const prompt = rejectionPrompt(task, turn, cycle, textReason)
    try {
      await startTask(task, workspace, { reuseSession: true, promptOverride: prompt })
    } catch {
      await startTask(task, workspace, { reuseSession: false, promptOverride: prompt })
    }
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  const markReviewed = async (id, reviewed) => {
    const database = await db()
    const now = new Date().toISOString()
    database.prepare('UPDATE tasks SET reviewed_at = ?, updated_at = ? WHERE id = ?')
      .run(reviewed === true ? now : '', now, text(id))
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
  }

  /** Finish a done task: archive the row so it leaves the board. */
  const closeTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    if (task.status !== 'done') throw new Error('only a done task can be closed')
    const now = new Date().toISOString()
    database.prepare(`UPDATE tasks SET status = 'done', review_state = 'approved',
      reviewed_at = ?, archived_at = ?, updated_at = ? WHERE id = ?`)
      .run(now, now, now, task.id)
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  /** Move a task out of the board into the local archive. */
  const archiveTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    if (task.status !== 'pending_approval' && task.status !== 'in_review' && task.status !== 'blocked') {
      throw new Error('only a task in review or blocked can be archived')
    }
    const now = new Date().toISOString()
    // A blocked task still counts as pending work; cancel it so the cycle can move on.
    const status = task.status === 'blocked' ? 'canceled' : task.status
    database.prepare('UPDATE tasks SET status = ?, archived_at = ?, updated_at = ? WHERE id = ?')
      .run(status, now, now, task.id)
    if (task.status === 'blocked') await finishTurnIfDone(task.turn_id)
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  /** Cancel an archived task; the local row stays archived. */
  const cancelTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    if (task.archived_at === '') throw new Error('only an archived task can be canceled')
    const now = new Date().toISOString()
    database.prepare(`UPDATE tasks SET status = 'canceled', review_state = 'canceled',
      reviewed_at = ?, updated_at = ? WHERE id = ?`)
      .run(now, now, task.id)
    return database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
  }

  const notifyTurnReady = (turn, cycle, head, repoRoot) => {
    const notifications = ctx.get('notifications')
    if (notifications === undefined) return
    const id = `fashlight-turn-${turn.id}`
    const base = turn.base_branch === '' ? (cycle.base_branch === '' ? 'main' : cycle.base_branch) : turn.base_branch
    const note = turn.note.trim() === '' ? '' : ` After merge: ${turn.note.trim()}`
    notifications.push({
      id,
      title: `Turn ${turn.number} ready · ${cycle.branch}`,
      body: `Branch ${cycle.branch} is at ${head.slice(0, 7)} in ${repoRoot}. Not merged into ${base}.${note} Review: git diff ${base}...${cycle.branch}. Merge: git checkout ${base} && git merge --no-ff ${cycle.branch}.`,
      kind: 'fashlight',
      source: 'dsh-fashlight',
      actions: [{ id: 'open-review', label: 'Open board' }],
    })
    notifications.onAction(id, async (actionId) => {
      if (actionId === 'open-review') return { panel: 'fashlight' }
    })
  }

  /** Publish the finished turn as the real cycle branch in the repo. */
  const finishTurn = async (turn) => {
    // A turn already in review can get another commit (for example after a
    // rejection); republish so the real cycle branch follows the new HEAD.
    if (turn.state === 'done') return
    const database = await db()
    const cycle = await cycleById(turn.cycle_id)
    if (cycle === undefined) throw new Error('No cycle for this turn')
    const workspace = workspaceOfTurn(turn) ?? workspaceForCycle(cycle)
    if (workspace === undefined) throw new Error('No workspace links this cycle')
    const repoRoot = await repoRootOf(workspace)
    const head = await git(turn.worktree_path, ['rev-parse', 'HEAD'])
    await git(repoRoot, ['update-ref', `refs/heads/${cycle.branch}`, head])
    const now = new Date().toISOString()
    database.prepare("UPDATE turns SET state = 'review', finished_at = ?, last_error = '' WHERE id = ?").run(now, turn.id)
    database.prepare('UPDATE cycles SET worktree_path = ?, base_sha = ? WHERE id = ?').run(turn.worktree_path, head, cycle.id)
    notifyTurnReady(turn, cycle, head, repoRoot)
  }

  /** Start the next queued task in the turn, or publish the turn when the queue is empty. */
  const advanceTurn = async (task) => {
    if (task.turn_id === '') return
    const database = await db()
    const turn = await turnById(task.turn_id)
    if (turn === undefined) return
    // A paused turn keeps the submitted task in review and waits for Resume.
    if (turn.state === 'paused') return
    const next = database.prepare("SELECT * FROM tasks WHERE turn_id = ? AND status = 'todo' ORDER BY sequence ASC, priority DESC, created_at ASC LIMIT 1").get(turn.id)
    if (next !== undefined) {
      try {
        await startTask(next, workspaceOf(next))
      } catch (error) {
        database.prepare("UPDATE turns SET state = 'blocked', last_error = ? WHERE id = ?").run(message(error), turn.id)
        lastError = message(error)
      }
      return
    }
    try {
      await finishTurn(turn)
    } catch (error) {
      database.prepare("UPDATE turns SET state = 'blocked', last_error = ? WHERE id = ?").run(message(error), turn.id)
      lastError = message(error)
    }
  }

  const submitTask = async (task, summary = '') => {
    if (task.status === 'in_review') return { commit: task.commit_hash, stat: task.diff_stat }
    if (task.status !== 'doing') throw new Error('This task is not in progress')
    const database = await db()
    const cycle = await cycleForTask(task)
    if (cycle === undefined) throw new Error('No cycle for this task')
    const turn = await turnById(task.turn_id)
    if (turn === undefined) throw new Error('No turn for this task')
    if (turn.worktree_path === '' || !existsSync(turn.worktree_path)) throw new Error('The turn worktree is missing')
    const dirty = await git(turn.worktree_path, ['status', '--porcelain'])
    if (dirty !== '') throw new Error('Commit your changes before submitting')
    const commit = await git(turn.worktree_path, ['rev-parse', 'HEAD'])
    const base = task.base_sha === '' ? cycle.base_sha : task.base_sha
    if (commit === base) throw new Error('No commit since this task started')
    const stat = await git(turn.worktree_path, ['diff', '--stat', `${base}..${commit}`])
    const now = new Date().toISOString()
    database.prepare(`UPDATE tasks SET
      status = 'in_review', commit_hash = ?, diff_stat = ?, submit_summary = ?,
      review_state = 'pending', submitted_at = ?, last_error = '', updated_at = ?
      WHERE id = ?`).run(commit, stat, text(summary), now, now, task.id)
    if (task.cycle_id !== '') resequenceCycle(database, task.cycle_id)
    const updated = database.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id)
    notifyReview(updated)
    await advanceTurn(updated)
    return { commit, stat }
  }

  const diffForTask = async (id) => {
    const database = await db()
    const task = database.prepare('SELECT * FROM tasks WHERE id = ?').get(text(id))
    if (task === undefined) throw new Error('task not found')
    const cycle = await cycleForTask(task)
    if (cycle === undefined) throw new Error('No cycle for this task')
    const turn = await turnById(task.turn_id)
    if (turn === undefined) throw new Error('No turn for this task')
    if (turn.worktree_path === '' || !existsSync(turn.worktree_path)) throw new Error('The turn worktree is missing')
    const base = task.base_sha === '' ? cycle.base_sha : task.base_sha
    const commit = task.commit_hash === '' ? 'HEAD' : task.commit_hash
    const stat = await git(turn.worktree_path, ['diff', '--stat', `${base}..${commit}`])
    let diff = await git(turn.worktree_path, ['diff', '--unified=3', `${base}..${commit}`])
    const truncated = diff.length > DIFF_LIMIT
    if (truncated) diff = `${diff.slice(0, DIFF_LIMIT)}\n\n[diff truncated]`
    return { stat, diff, truncated }
  }

  const saveConfig = (input) => {
    const next = normalizeConfig({ ...cfg, ...input })
    writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`)
    cfg = next
    notifyBoard()
    return next
  }

  ctx.tools.register({
    name: 'fashlight_task',
    description: 'Report progress on the Fashlight issue linked to this session. Call submit after committing, note to record post-merge steps, or blocked when you cannot continue.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['submit', 'status', 'blocked', 'note'],
          description: 'submit (the commit is ready for review) | status (current task) | blocked (cannot continue) | note (update the turn note).',
        },
        summary: { type: 'string', description: 'Short summary of the change for submit.' },
        reason: { type: 'string', description: 'Why the task is blocked.' },
        note: { type: 'string', description: 'Post-merge steps for the turn, such as migrations or version bumps.' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['message'],
        properties: {
          message: { type: 'string' },
          taskId: { type: 'string' },
          status: { type: 'string' },
          commit: { type: 'string' },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: value.message }]
      },
    },
    async execute(args, exec) {
      const sessionId = exec.agent?.id
      if (sessionId === undefined) throw new Error('fashlight_task requires an agent session')
      const database = await db()
      const task = database.prepare('SELECT * FROM tasks WHERE session_id = ?').get(sessionId)
      if (task === undefined) throw new Error('No Fashlight issue is linked to this session')
      if (args.action === 'status') {
        const cycle = await cycleForTask(task)
        return {
          message: `${task.identifier || task.title}: ${task.status}${cycle === undefined ? '' : ` on ${cycle.branch}`}.`,
          taskId: task.id,
          status: task.status,
          commit: task.commit_hash,
        }
      }
      if (args.action === 'submit') {
        const result = await submitTask(task, text(args.summary))
        return {
          message: `Submitted ${task.identifier || task.title} for review at ${result.commit.slice(0, 7)}.`,
          taskId: task.id,
          status: 'in_review',
          commit: result.commit,
        }
      }
      if (args.action === 'note') {
        const turn = await turnById(task.turn_id)
        if (turn === undefined) throw new Error('No turn is linked to this task')
        await saveTurnNote(turn.id, text(args.note))
        return { message: `Updated the turn note for turn ${turn.number}.`, taskId: task.id, status: task.status }
      }
      if (args.action === 'blocked') {
        const reason = text(args.reason).trim()
        if (reason === '') throw new Error('Enter a blocked reason')
        database.prepare("UPDATE tasks SET status = 'blocked', last_error = ?, updated_at = ? WHERE id = ?")
          .run(reason, new Date().toISOString(), task.id)
        notifyBlocked(task, reason)
        return { message: `Marked ${task.identifier || task.title} blocked.`, taskId: task.id, status: 'blocked' }
      }
      throw new Error(`unknown action ${String(args.action)}`)
    },
  })

  // A turn that ends without a submit is either a finished commit or a stuck
  // agent. Auto-submit a clean new commit; otherwise surface the blocker.
  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end') return
    void (async () => {
      try {
        const database = await db()
        const task = database.prepare("SELECT * FROM tasks WHERE session_id = ? AND status = 'doing'").get(session.id)
        if (task === undefined) return
        const turn = await turnById(task.turn_id)
        if (turn === undefined || turn.worktree_path === '') return
        const dirty = await git(turn.worktree_path, ['status', '--porcelain'])
        const head = await git(turn.worktree_path, ['rev-parse', 'HEAD'])
        if (dirty === '' && head !== task.base_sha) {
          await submitTask(task, '')
          return
        }
        const reason = dirty === '' ? 'No commit after the turn ended' : 'Uncommitted changes after the turn ended'
        database.prepare("UPDATE tasks SET status = 'blocked', last_error = ?, updated_at = ? WHERE id = ?")
          .run(reason, new Date().toISOString(), task.id)
        notifyBlocked(task, reason)
      } catch (error) {
        lastError = message(error)
      }
    })()
  }), 'dsh-fashlight: turn end')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-fashlight/board',
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        sendJson(res, 200, await board())
      } catch (error) {
        sendJson(res, 500, { error: message(error) })
      }
    },
  }), 'dsh-fashlight: board route')

  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-fashlight/events',
      handler: (req, res) => {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })
        res.write('retry: 2000\n\n')
        subscribers.add(res)
        const heartbeat = setInterval(() => {
          try {
            res.write(': ping\n\n')
          } catch {
            // The close handler removes the dead subscriber.
          }
        }, 25_000)
        req.on('close', () => {
          clearInterval(heartbeat)
          subscribers.delete(res)
        })
      },
    })
    return () => {
      dispose()
      for (const res of subscribers) res.end()
      subscribers.clear()
    }
  }, 'dsh-fashlight: events route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-fashlight/diff',
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const taskId = url.searchParams.get('taskId') ?? ''
        if (taskId === '') throw new Error('taskId is required')
        sendJson(res, 200, await diffForTask(taskId))
      } catch (error) {
        sendJson(res, 400, { error: message(error) })
      }
    },
  }), 'dsh-fashlight: diff route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-fashlight/act',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        if (body.op === 'move') {
          await move(String(body.id), String(body.status))
          sendJson(res, 200, { ok: true })
          return
        }
        if (body.op === 'createTask') {
          sendJson(res, 200, { ok: true, id: await createTask(body.task ?? {}) })
          return
        }
        if (body.op === 'removeTask') {
          const database = await db()
          const found = database.prepare('SELECT * FROM tasks WHERE id = ?').get(String(body.id))
          if (found === undefined) throw new Error('task not found')
          database.prepare('DELETE FROM tasks WHERE id = ?').run(found.id)
          sendJson(res, 200, { ok: true })
          return
        }
        if (body.op === 'createProject') {
          sendJson(res, 200, { ok: true, project: await createProject(body.project ?? {}) })
          return
        }
        if (body.op === 'updateProject') {
          sendJson(res, 200, { ok: true, project: await updateProject(body.project ?? {}) })
          return
        }
        if (body.op === 'removeProject') {
          sendJson(res, 200, { ok: true, ...(await removeProject(body.id)) })
          return
        }
        if (body.op === 'createCycle') {
          sendJson(res, 200, { ok: true, cycle: await createCycle(body.cycle ?? {}) })
          return
        }
        if (body.op === 'removeCycle') {
          sendJson(res, 200, { ok: true, ...(await removeCycle(body.id)) })
          return
        }
        if (body.op === 'closeCycle') {
          sendJson(res, 200, { ok: true, cycle: await closeCycle(body.cycleId) })
          return
        }
        if (body.op === 'mergeCycle') {
          sendJson(res, 200, { ok: true, cycle: await mergeCycle(body.cycleId) })
          return
        }
        if (body.op === 'updateCycle') {
          sendJson(res, 200, { ok: true, cycle: await updateCycle(body.cycle ?? {}) })
          return
        }
        if (body.op === 'updateTaskFields') {
          sendJson(res, 200, { ok: true, task: await updateTaskFields(body.task ?? {}) })
          return
        }
        if (body.op === 'clearDone') {
          sendJson(res, 200, { ok: true, ...(await clearDone(body.boardId)) })
          return
        }
        if (body.op === 'approve') {
          sendJson(res, 200, { ok: true, task: await approveTask(body.id) })
          return
        }
        if (body.op === 'reject') {
          sendJson(res, 200, { ok: true, task: await rejectTask(body.id, body.reason) })
          return
        }
        if (body.op === 'markReviewed') {
          sendJson(res, 200, { ok: true, task: await markReviewed(body.id, body.reviewed === true) })
          return
        }
        if (body.op === 'close') {
          sendJson(res, 200, { ok: true, task: await closeTask(body.id) })
          return
        }
        if (body.op === 'archive') {
          sendJson(res, 200, { ok: true, task: await archiveTask(body.id) })
          return
        }
        if (body.op === 'cancel') {
          sendJson(res, 200, { ok: true, task: await cancelTask(body.id) })
          return
        }
        if (body.op === 'start') {
          const database = await db()
          const found = database.prepare('SELECT * FROM tasks WHERE id = ?').get(String(body.id))
          if (found === undefined) throw new Error('task not found')
          if (found.status === 'blocked' && found.turn_id !== '') {
            await startTask(found, workspaceOf(found), { reuseSession: true })
            sendJson(res, 200, { ok: true })
            return
          }
          const turn = await startWorking({ cycleId: found.cycle_id, taskId: found.id })
          sendJson(res, 200, { ok: true, turn })
          return
        }
        if (body.op === 'startWorking') {
          sendJson(res, 200, { ok: true, turn: await startWorking(body) })
          return
        }
        if (body.op === 'saveTurnNote') {
          sendJson(res, 200, { ok: true, turn: await saveTurnNote(body.turnId, body.note) })
          return
        }
        if (body.op === 'pauseTurn') {
          sendJson(res, 200, { ok: true, turn: await pauseTurn(body.turnId) })
          return
        }
        if (body.op === 'resumeTurn') {
          sendJson(res, 200, { ok: true, turn: await resumeTurn(body.turnId) })
          return
        }
        if (body.op === 'unapprove') {
          sendJson(res, 200, { ok: true, task: await unapproveTask(body.id) })
          return
        }
        if (body.op === 'assign') {
          await assign(String(body.id), String(body.workspaceId))
          sendJson(res, 200, { ok: true })
          return
        }
        if (body.op === 'saveConfig') {
          sendJson(res, 200, { ok: true, config: saveConfig(body.config ?? {}) })
          return
        }
        if (body.op === 'addBoard') {
          sendJson(res, 200, { ok: true, config: addBoard(body.board ?? {}) })
          return
        }
        if (body.op === 'saveBoard') {
          sendJson(res, 200, { ok: true, config: saveBoard(body.board ?? {}) })
          return
        }
        if (body.op === 'removeBoard') {
          sendJson(res, 200, { ok: true, config: await removeBoard(body.id) })
          return
        }
        if (body.op === 'addWorkspace') {
          sendJson(res, 200, { ok: true, config: await addWorkspace({ boardId: body.boardId, workspace: body.workspace ?? {} }) })
          return
        }
        if (body.op === 'removeWorkspace') {
          sendJson(res, 200, { ok: true, config: removeWorkspace({ boardId: body.boardId, id: body.id }) })
          return
        }
        sendJson(res, 400, { ok: false, error: `unknown op "${String(body.op)}"` })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: message(error) })
      }
    },
  }), 'dsh-fashlight: act route')

  const commandHandler = async ({ rawInput }: { rawInput: string }): Promise<{ kind: 'success' | 'error'; text: string }> => {
    const parts = rawInput.trim().split(/\s+/).filter((part) => part !== '')
    const sub = parts[0] ?? 'status'
    if (sub === 'status') {
      const state = await board()
      const counts = new Map<string, number>()
      for (const task of state.tasks) counts.set(task.status, (counts.get(task.status) ?? 0) + 1)
      const summary = [...counts.entries()].map(([status, count]) => `${status} ${count}`).join(', ') || 'no issues'
      return {
        kind: 'success',
        text: [
          `boards: ${state.boards.map((entry) => entry.name).join(', ') || 'none'}`,
          `projects: ${state.projects.length}`,
          `cycles: ${state.cycles.length}`,
          `issues: ${summary}`,
          ...(state.lastError ? [`last error: ${state.lastError}`] : []),
        ].join('\n'),
      }
    }
    if (sub === 'projects') {
      const state = await board()
      if (state.projects.length === 0) return { kind: 'success', text: 'No projects yet.' }
      return { kind: 'success', text: state.projects.map(project => `${project.id} ${project.name}`).join('\n') }
    }
    if (sub === 'issues' || sub === 'tasks') {
      const state = await board()
      const wanted = parts[1]
      const tasks = wanted === undefined ? state.tasks : state.tasks.filter((task) => task.status === wanted)
      if (tasks.length === 0) return { kind: 'success', text: 'No matching issues.' }
      const lines = tasks.slice(0, 15).map((task) => `${String(task.status).padEnd(9)} ${task.identifier || task.id} ${task.title}`)
      return { kind: 'success', text: lines.join('\n') }
    }
    if (sub === 'start') {
      if (parts[1] === undefined) return { kind: 'error', text: 'Usage: /fashlight start <issue id>' }
      const database = await db()
      const task = database.prepare('SELECT * FROM tasks WHERE id = ? OR identifier = ?').get(parts[1], parts[1])
      if (task === undefined) return { kind: 'error', text: 'issue not found' }
      await startWorking({ cycleId: task.cycle_id, taskId: task.id })
      return { kind: 'success', text: `Started ${task.identifier || task.id}.` }
    }
    if (sub === 'done') {
      if (parts[1] === undefined) return { kind: 'error', text: 'Usage: /fashlight done <issue id>' }
      const database = await db()
      const task = database.prepare('SELECT * FROM tasks WHERE id = ? OR identifier = ?').get(parts[1], parts[1])
      if (task === undefined) return { kind: 'error', text: 'issue not found' }
      await move(task.id, 'done')
      return { kind: 'success', text: `Completed ${task.identifier || task.id}.` }
    }
    return { kind: 'error', text: 'Subcommands: status, projects, issues [status], start <id>, done <id>' }
  }

  // Optional: a headless composition has no command registry, and the plugin still works.
  ctx.inject(['commands'], (scope: CommandScope) => {
    scope.effect(() => scope.commands.register({
      name: 'fashlight',
      description: 'Report the Fashlight board, list projects and issues, or move an issue',
      input: { hint: '<status|projects|issues|start|done>' },
      handler: commandHandler,
    }), 'dsh-fashlight: /fashlight command')
  })

  void (async () => {
    try {
      await db()
    } catch (error) {
      lastError = message(error)
    }
  })()
}
