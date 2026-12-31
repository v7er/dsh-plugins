/**
 * Split workbench: a horizontal commit timeline with its branch lanes, changed
 * files, and the diff or file on the left; the shipped Conversation content on
 * the right. Registered over `main.conversation` only while the focused Session
 * sits in a Git repository.
 */
import React from 'react'
import { addedLines, diffSides, parseUnifiedDiff, type DiffRow } from './git-diff'
import { buildGraph, graphSelectionEdges } from './git-graph'
import { buildFileTree, rangeKeys, type GitTreeNode } from './git-file-tree'
import { highlightHtml, highlightLines, type HighToken } from './highlight'
import type { GitChange, GitRefName } from './git-tree'
import { logoOf, useProjectLogos } from './project-logo'

const h: any = React.createElement

/** View chosen by the split's own tab strip; the embedded body reads it as an owner prop. */
const SplitViewContext = React.createContext('chat')

/**
 * Replace the Factory's `views` local slot so the split, not the stored
 * preference, decides which registered Conversation View renders.
 */
function EmbeddedSessionViews({ renderSlot }: { renderSlot: (name: string, owner?: object) => React.ReactNode }): React.ReactNode {
  return renderSlot('conversation.session', { view: React.useContext(SplitViewContext) })
}

const EMBEDDED_CONTENT_SLOTS = { views: EmbeddedSessionViews }

const DIFF_ROW_LIMIT = 2500
// shortcut: Shiki is skipped above 200 KB so a giant file cannot freeze the pane.
const HIGHLIGHT_MAX = 200_000
const HISTORY_LIMIT = 32
const HISTORY_COL = 248
const HISTORY_LANE = 28
const HISTORY_TOP = 16
const HISTORY_DOT = 14
const CHANGES_MIN = 180
const CHANGES_MAX = 520
const SPLIT_MIN = 25
const SPLIT_MAX = 75
const AUTO_REFRESH_MS = 3000
const NOTICE_MS = 60_000

type Translate = (key: string, params?: Record<string, string | number>) => string
type SelectorHook = (selector: (value: any) => any) => any
type RenderFactories = (name: string, props: object, options?: object) => React.ReactNode

/** One `conversation.view` registration, handed in by the client registration. */
export interface ViewTab {
  id: string
  label: string | (() => string)
}

export interface GitSplitProps {
  t: Translate
  sessionId?: string
  useSession?: SelectorHook
  useSessions?: SelectorHook
  useConversation?: SelectorHook
  renderFactorySlot?: RenderFactories
  views?: ViewTab[]
  onToggleSidebar?: () => void
  /** Whether the right sidebar is open now; read on render so the toggle can point the way it moves. */
  isSidebarOpen?: () => boolean
  /** Suppress DSH shortcuts while an embedded editor owns the keyboard. */
  onEditorKeys?: (captured: boolean) => void
  /** Open the Session an issue's agent run owns. */
  onOpenSession?: (sessionId: string) => void
}

interface RepoCommit {
  hash: string
  short: string
  author: string
  date: string
  parents: string[]
  subject: string
  refs?: GitRefName[]
}

interface RepoInfo {
  root: string
  name: string
  branch: string
  head?: string
  commits: RepoCommit[]
}

interface FileInfo {
  content?: string
  size?: number
  mtime?: number
  binary?: boolean
  tooLarge?: boolean
  error?: string
}

/** Telescope-style finder over the changed files: fuzzy paths, or grep their text. */
type PaletteMode = 'files' | 'grep'

interface PaletteState {
  mode: PaletteMode
  query: string
  index: number
}

interface GrepHit {
  path: string
  line: number
  text: string
}

interface GrepState {
  hits: GrepHit[]
  loading: boolean
  error: string | null
  truncated: boolean
}

/** Subsequence match on a path, case-insensitive; null when the query misses. */
function fuzzyScore(text: string, query: string): number | null {
  const haystack = text.toLowerCase()
  let score = 0
  let at = 0
  let last = -1
  for (const char of query.toLowerCase()) {
    const found = haystack.indexOf(char, at)
    if (found === -1) return null
    score += found === last + 1 ? 3 : 1
    if (found === 0 || haystack[found - 1] === '/') score += 2
    at = found + 1
    last = found
  }
  return score - text.length * 0.01
}

/** One retry offered by a notice, such as setting the branch's upstream. */
interface NoticeAction {
  label: string
  title: string
  run: () => void
}

/** The pane's last action line: a result, a warning with a retry, or a failure. */
type Notice = { kind: 'ok' | 'warn' | 'error'; text: string; action?: NoticeAction }

/** One row of the editor popover, as `/dsh-workspace/editors` reports it. */
interface EditorChoice {
  id: string
  label: string
  icon?: string
  color?: string
  available?: boolean
  reason?: string
}

/** Desktop editors this setup does not offer; filtered in the client too, so a stale Host cannot list them. */
const HIDDEN_EDITOR_IDS = new Set(['cursor', 'sublime', 'zed'])

/** One open editor tab beside the permanent Code tab. */
interface EditorTab {
  id: string
  label: string
  icon?: string
  color?: string
  url: string
  /** Session the tab belongs to; tabs of other Sessions stay mounted but hidden. */
  session: string
}

/** Unique tab id across Sessions: the Host runs one editor process per editor and Session. */
const editorTabKey = (session: string, editorId: string): string => session + '\u0000' + editorId

/** One git-bug issue as `/dsh-workspace/issues` lists it. */
interface IssueRow {
  id: string
  short: string
  title: string
  status: 'open' | 'closed'
  author: string
  created: string
  labels: string[]
}

/** One issue with its comments, as the menu's detail view shows it. */
interface IssueDetail extends IssueRow {
  comments: Array<{ id: string; author: string; message: string }>
}

/** One issue's agent run, as the Host reports it. */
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

/** Stand-in for a missing standard hook, keeping hook order stable. */
function useAbsent(selector: (value: unknown) => unknown): unknown {
  return selector(undefined)
}

/** Resolve the shell phase the same way the shipped main panel does. */
function phaseOf(session: any, conversation: any): string {
  if (session === undefined || conversation === undefined) return 'blank'
  const active = (conversation.activeTargets?.size ?? 0) > 0
    || (!session.blank && !session.awaitingFirstTurn)
    || session.running
  return active ? 'active' : session.promptAttempted ? 'engaging' : 'blank'
}

async function fetchGit(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString()
  const response = await fetch('/dsh-workspace/git?' + query, { cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : String(response.status))
  return data
}

/** Working-tree and commit actions post to the same route. */
async function postGit(params: Record<string, string>, body: object): Promise<any> {
  const query = new URLSearchParams(params).toString()
  const response = await fetch('/dsh-workspace/git?' + query, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : String(response.status))
  return data
}

/** The pane's issue menu talks to its own same-origin route. */
async function fetchIssues(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString()
  const response = await fetch('/dsh-workspace/issues?' + query, { cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : String(response.status))
  return data
}

/** Creating, commenting, and closing issues post to the same route. */
async function postIssues(body: object): Promise<any> {
  const response = await fetch('/dsh-workspace/issues', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : String(response.status))
  return data
}

/** A working-tree change carries both porcelain columns; a commit does not. */
type GitFile = GitChange & { index?: string; worktree?: string }

type FileGroup = 'staged' | 'unstaged' | 'untracked' | 'single'

/** The letter to show for a row in its own column. */
function groupCode(change: GitFile, group: FileGroup): string {
  if (group === 'staged') return change.index ?? change.status
  if (group === 'untracked') return '?'
  if (group === 'unstaged') return change.worktree ?? change.status
  return change.status
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Local calendar day, as the card's date line. */
function day(iso: string): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

/** Local date and minute, as the header's meta line. */
function stamp(iso: string): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  return day(iso) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

function CopyIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  },
  h('rect', { width: 14, height: 14, x: 8, y: 8, rx: 2, ry: 2 }),
  h('path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }))
}

function MergeIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  },
  h('circle', { cx: 18, cy: 18, r: 3 }),
  h('circle', { cx: 6, cy: 6, r: 3 }),
  h('path', { d: 'M6 21V9a9 9 0 0 0 9 9' }))
}

function BranchIcon({ size = 12 }: { size?: number }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }, h('path', { d: 'M6 3v12M6 21a3 3 0 1 0 0 -6a3 3 0 0 0 0 6M18 9a3 3 0 1 0 0 -6a3 3 0 0 0 0 6M6 15a9 9 0 0 0 9 -9' }))
}

function PlusIcon({ size = 12 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2.4, strokeLinecap: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M12 5v14M5 12h14' }))
}

function MinusIcon({ size = 12 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2.4, strokeLinecap: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M5 12h14' }))
}

function CheckIcon({ size = 12 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, h('path', { d: 'm5 12 4 4 10-10' }))
}

function UndoIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M9 14 4 9l5-5' }), h('path', { d: 'M4 9h10a6 6 0 0 1 0 12h-3' }))
}

function FolderIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z' }))
}

function ChevronIcon({ open }: { open: boolean }) {
  return h('svg', {
    width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
    className: 'dsh-git-chevron' + (open ? ' is-open' : ''), 'aria-hidden': true,
  }, h('path', { d: 'm9 6 6 6-6 6' }))
}

function FlatIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M4 6h16M4 12h16M4 18h16' }))
}

function TreeViewIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, h('path', { d: 'M4 6h16M4 6v12M8 12h12M8 12v6M12 18h8' }))
}

function EditorIcon({ size = 13 }: { size?: number }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, h('path', { d: 'm9 6-6 6 6 6' }), h('path', { d: 'm15 6 6 6-6 6' }))
}

function statusLabel(status: string, t: Translate): string {
  const key = 'git.status.' + status
  return t(key)
}

/** Split a repo path into its directory (muted) and name. */
function pathParts(path: string): { dir: string; name: string } {
  const cut = path.lastIndexOf('/')
  return cut === -1 ? { dir: '', name: path } : { dir: path.slice(0, cut + 1), name: path.slice(cut + 1) }
}

function countText(change: GitChange): string {
  if (change.additions == null && change.deletions == null) return ''
  return `+${change.additions ?? 0}\u2009\u2212${change.deletions ?? 0}`
}

/** A text field that reads as text until focused, and grows with its value. */
function AutoTextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>): React.ReactElement {
  const { value } = props
  const ref = React.useRef<HTMLTextAreaElement | null>(null)
  React.useLayoutEffect(() => {
    const node = ref.current
    if (node === null) return
    node.style.height = 'auto'
    node.style.height = node.scrollHeight + 'px'
  }, [value])
  return h('textarea', { ...props, ref, rows: 1 })
}

const GIT_CSS = `
.dsh-git-split {
  display: flex;
  height: 100%;
  min-width: 0;
  min-height: 0;
  text-align: left;
  background: var(--dsw-alias-bg-layer-1);
  container-type: inline-size;
}
.dsh-git-code {
  display: flex;
  flex-direction: column;
  flex: 0 0 58%;
  min-width: 420px;
  min-height: 0;
  border-right: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-history {
  flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-history-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px 2px;
}
.dsh-git-history-title { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.dsh-git-project-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: none;
  margin: 3px 6px 3px 0;
  overflow: hidden;
  border-radius: var(--dsw-radius-xs);
}
.dsh-git-project-logo img { display: block; width: 100%; height: 100%; object-fit: contain; }
.dsh-git-history-subject {
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-git-history-meta {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-git-head-actions { position: relative; display: flex; align-items: center; gap: 6px; flex: none; }
.dsh-git-rebase-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
  max-width: 240px;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-panel);
}
.dsh-git-rebase-item {
  display: flex;
  align-items: center;
  padding: 6px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
}
.dsh-git-rebase-item:hover { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-rebase-item:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-head-sep { width: 1px; height: 16px; background: var(--dsw-alias-border-l1); flex: none; }
.dsh-git-head-group {
  display: inline-flex;
  align-items: center;
  flex: none;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
}
.dsh-git-head-group .dsh-git-action {
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
}
.dsh-git-head-group .dsh-git-action-icon { font-size: 13px; line-height: 1; }
.dsh-git-head-group .dsh-git-action + .dsh-git-action { border-left: 1px solid var(--dsw-alias-border-l1); }
.dsh-git-head-group .dsh-git-action:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-head-group .dsh-git-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-head-branch {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 96px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-git-editor-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  cursor: pointer;
}
.dsh-git-editor-button:hover,
.dsh-git-editor-button[aria-expanded="true"] {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
}
.dsh-git-editor-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-editor-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 180px;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-panel);
}
.dsh-git-editor-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
}
.dsh-git-editor-item:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-editor-item:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-editor-item:disabled { opacity: 0.45; cursor: default; }
.dsh-git-editor-icon,
.dsh-git-tab-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}
.dsh-git-editor-icon { width: 22px; height: 22px; font-size: 11px; }
.dsh-git-editor-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-git-editor-reason { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.dsh-git-editor-hint { padding: 8px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsh-git-editor-error { padding: 6px 8px; color: var(--dsw-alias-state-error-primary); font-size: 11px; }
.dsh-git-issues-body { flex: 1; min-height: 0; min-width: 0; }
.dsh-git-issues { display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; }
.dsh-git-issues-work { display: flex; flex: 1; min-height: 0; min-width: 0; }
.dsh-git-issues-main { display: flex; flex-direction: column; flex: 4 1 0; min-width: 280px; min-height: 0; }
.dsh-git-issues-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-issues-head > button:last-child { margin-left: auto; }
.dsh-git-issues-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  font-weight: 600;
}
.dsh-git-issue-count {
  padding: 0 6px;
  border-radius: 9999px;
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.dsh-git-issues-user {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-issue-kanban {
  display: flex;
  flex: 1;
  min-height: 0;
  gap: 12px;
  padding: 12px;
  overflow: auto;
}
.dsh-git-issue-column {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-width: 220px;
  min-height: 0;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-issue-column.is-closed { opacity: 0.85; }
.dsh-git-issue-column-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: none;
  padding: 8px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-git-issue-column-title {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.dsh-git-issue-column-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
}
.dsh-git-issue-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: grab;
}
.dsh-git-issue-card:hover { border-color: var(--dsw-alias-border-l3); background: var(--dsw-alias-bg-layer-3); }
.dsh-git-issue-card:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-issue-card.is-busy { opacity: 0.6; }
.dsh-git-issue-card-title { font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.dsh-git-issue-list { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; }
.dsh-git-issue-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-git-issue-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-git-issue-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-issue-row.is-busy { opacity: 0.6; }
.dsh-git-issue-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--dsw-alias-state-success-primary);
}
.dsh-git-issue-dot.is-closed { background: var(--dsw-alias-state-done-primary); }
.dsh-git-issue-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-issue-meta { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; white-space: nowrap; }
.dsh-git-issue-pane {
  display: flex;
  flex-direction: column;
  flex: 6 1 0;
  min-width: 420px;
  max-width: 100%;
  min-height: 0;
  border-left: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-issue-pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-git-issue-pane-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 12px;
  overflow-y: auto;
}
.dsh-git-issue-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.dsh-git-issue-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-issue-close:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-issues-actions { display: flex; gap: 6px; }
.dsh-git-issue-primary,
.dsh-git-issue-secondary {
  height: 26px;
  padding: 0 8px;
  border-radius: var(--dsw-radius-sm);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-issue-primary {
  border: 1px solid var(--dsw-alias-state-success-primary);
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
  font-weight: 600;
}
.dsh-git-issue-primary:disabled { opacity: 0.6; cursor: default; }
.dsh-git-issue-secondary {
  border: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.dsh-git-issue-secondary:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-issue-secondary:disabled { opacity: 0.6; cursor: default; }
.dsh-git-issue-primary:focus-visible,
.dsh-git-issue-secondary:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-issue-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-issue-textarea { resize: vertical; min-height: 56px; }
.dsh-git-issue-textarea:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-title-input {
  width: 100%;
  box-sizing: border-box;
  margin: 0 0 0 -5px;
  padding: 1px 4px;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  resize: none;
  overflow: hidden;
}
.dsh-git-issue-title-input:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-git-issue-title-input:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-issue-comments { display: flex; flex-direction: column; gap: 6px; }
.dsh-git-issue-comment { padding: 6px 8px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.dsh-git-issue-comment-head { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.dsh-git-issue-detail { display: block; }
.dsh-git-issue-main { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dsh-git-issue-crumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-issue-crumb-sep { opacity: 0.6; }
.dsh-git-issue-status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--dsw-alias-state-success-primary);
}
.dsh-git-issue-status-dot.is-closed { background: var(--dsw-alias-state-done-primary); }
.dsh-git-issue-section-title {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.dsh-git-issue-compose {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-git-issue-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 9999px;
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 1;
  font-weight: 600;
}
.dsh-git-issue-comment-author { flex: 1; min-width: 0; }
.dsh-git-issue-props { display: flex; flex-direction: column; gap: 2px; }
.dsh-git-issue-prop-row { display: flex; align-items: center; gap: 8px; min-height: 28px; }
.dsh-git-issue-prop-row .dsh-git-prop-label { flex: 0 0 88px; }
.dsh-git-issue-prop-row .dsh-git-prop-value { justify-content: flex-start; }
.dsh-git-issue-prop-row .dsh-git-prop-select { max-width: none; text-align: left; }
.dsh-git-issue-prop-block { display: flex; flex-direction: column; align-items: stretch; gap: 4px; padding: 4px 0; }
.dsh-git-prop-label { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.dsh-git-prop-value {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-prop-select {
  max-width: 140px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: right;
  cursor: pointer;
}
.dsh-git-prop-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-prop-static {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-issue-danger {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-git-issue-danger-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.dsh-git-issue-danger-btn {
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-state-error-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-issue-danger-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-issue-danger-btn:disabled { opacity: 0.6; cursor: default; }
.dsh-git-issue-danger-btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-issue-comment-body {
  margin: 0 -4px;
  padding: 2px 4px;
  border-radius: var(--dsw-radius-xs);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  cursor: text;
}
.dsh-git-issue-comment-body:hover { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-issue-comment-body:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-composer {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  flex: none;
  padding: 8px 12px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-issue-composer-input {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  max-height: 160px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  resize: vertical;
}
.dsh-git-issue-composer-input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-composer-create { height: 32px; flex: none; }
.dsh-git-issue-composer-row { display: flex; align-items: center; gap: 8px; }
.dsh-git-issue-select {
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-issue-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-composer-create { margin-left: auto; }
.dsh-git-issue-edit-input {
  width: 100%;
  box-sizing: border-box;
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-issue-edit-input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-add-label { display: flex; align-items: center; gap: 6px; }
.dsh-git-issue-add-label .dsh-git-issue-edit-input { flex: 1; min-width: 0; }
.dsh-git-issue-label-remove {
  margin-left: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1;
  cursor: pointer;
}
.dsh-git-issue-label-remove:hover { color: var(--dsw-alias-state-error-primary); }
.dsh-git-issue-label-remove:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-issue-labels { display: flex; flex-wrap: wrap; gap: 4px; }
.dsh-git-issue-label-chip {
  padding: 1px 6px;
  border-radius: 9999px;
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-issue-ai {
  align-self: flex-start;
  padding: 0 6px;
  border-radius: 9999px;
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.dsh-git-issue-ai.is-working { color: var(--dsw-alias-state-business-primary); }
.dsh-git-issue-ai.is-review { color: var(--dsw-alias-state-warn-primary); }
.dsh-git-issue-ai.is-blocked { color: var(--dsw-alias-state-error-primary); }
.dsh-git-issue-ai-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.dsh-git-issues-hint { padding: 8px 12px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.dsh-git-issues-error { padding: 6px 12px; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 16px; }
.dsh-git-workbench-bar {
  display: flex;
  align-items: stretch;
  flex: none;
  padding: 0 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-workbench-tabs {
  display: flex;
  align-items: stretch;
  flex: 1;
  min-width: 0;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
.dsh-git-workbench-editor { position: relative; display: flex; align-items: center; flex: none; padding-left: 8px; }
.dsh-git-workbench-tab {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 2px;
  padding-left: 8px;
  border-bottom: 2px solid transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 16px;
}
.dsh-git-workbench-tab.is-active {
  color: var(--dsw-alias-label-primary);
  border-bottom-color: var(--dsw-alias-state-success-primary);
}
.dsh-git-tab-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 2px;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-git-tab-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-tab-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.dsh-git-tab-close:hover { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-tab-close:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-code-body { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.dsh-git-editor-pane { display: flex; flex: 1; min-height: 0; background: var(--dsw-alias-bg-base); }
.dsh-git-editor-frame { flex: 1; width: 100%; min-height: 0; border: none; background: var(--dsw-alias-bg-base); }
.dsh-git-history-rail { overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; padding: 0 6px; }
/* The working tree is the timeline's last node: muted card, dashed dot. */
.dsh-git-card.is-worktree:not(.is-active) .dsh-git-card-body { background: var(--dsw-alias-bg-layer-2); }
.dsh-git-card.is-worktree:not(.is-active):hover .dsh-git-card-body { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-card-dot.is-worktree {
  border-style: dashed;
  border-color: var(--dsw-alias-state-success-primary);
  background: transparent;
  opacity: 1;
}
.dsh-git-card-dot.is-worktree.is-active { box-shadow: none; }
.dsh-git-history-track { position: relative; display: flex; align-items: stretch; min-height: auto; padding-bottom: 4px; }
.dsh-git-history-graph { position: absolute; top: 0; left: 0; pointer-events: none; }
.dsh-git-history-graph path {
  fill: none;
  stroke: var(--dsh-lane, var(--dsw-alias-state-success-primary));
  stroke-width: 2.2;
  stroke-linecap: round;
  opacity: 0.7;
  transition: opacity 120ms ease, stroke-width 120ms ease;
}
.dsh-git-history-graph.is-focused path { opacity: 0.2; }
.dsh-git-history-graph.is-focused path.is-related { opacity: 1; stroke-width: 3; }
.dsh-git-history-graph path.is-pending { stroke-dasharray: 3 3; opacity: 0.4; }
.dsh-git-history-graph.is-focused path.is-pending.is-related { opacity: 1; }
.dsh-git-history-graph path.is-lane-0, .dsh-git-card-dot.is-lane-0 { --dsh-lane: var(--dsw-alias-state-success-primary); }
.dsh-git-history-graph path.is-lane-1, .dsh-git-card-dot.is-lane-1 { --dsh-lane: var(--dsw-alias-state-business-primary); }
.dsh-git-history-graph path.is-lane-2, .dsh-git-card-dot.is-lane-2 { --dsh-lane: var(--dsw-alias-state-warn-primary); }
.dsh-git-history-graph path.is-lane-3, .dsh-git-card-dot.is-lane-3 { --dsh-lane: var(--dsw-alias-state-done-primary); }
.dsh-git-history-graph path.is-lane-4, .dsh-git-card-dot.is-lane-4 { --dsh-lane: var(--dsw-alias-state-idle-primary); }
.dsh-git-card {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 0 0 248px;
  width: 248px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  text-align: left;
  cursor: pointer;
  font: inherit;
}
.dsh-git-card-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 6px 12px 10px;
  border-radius: 6px;
}
.dsh-git-card:hover .dsh-git-card-body { background: var(--dsw-alias-bg-layer-2); }
.dsh-git-card:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-card.is-active .dsh-git-card-body { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-card-dot {
  position: absolute;
  top: 0;
  left: 14px;
  width: 9px;
  height: 9px;
  box-sizing: border-box;
  border: 2px solid var(--dsh-lane, var(--dsw-alias-state-success-primary));
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
  transform: translate(-50%, -50%);
  opacity: 0.8;
}
/* A merge commit carries extra weight, so its node is a touch wider. */
.dsh-git-card-dot.is-merge { width: 12px; height: 12px; border-width: 2.5px; }
.dsh-git-card-dot.is-active {
  opacity: 1;
  background: var(--dsh-lane, var(--dsw-alias-state-success-primary));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsh-lane, var(--dsw-alias-state-success-primary)) 24%, transparent);
}
.dsh-git-card-subject {
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-git-card-meta {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-git-card-refs { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; }
.dsh-git-ref {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  height: 14px;
  padding: 0 4px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-size: 10px;
  line-height: 12px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-git-ref.is-head {
  border-color: transparent;
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.dsh-git-ref.is-branch { color: var(--dsw-alias-state-success-primary); }
.dsh-git-ref.is-remote { color: var(--dsw-alias-state-business-primary); }
.dsh-git-ref.is-tag { color: var(--dsw-alias-state-warn-primary); }
.dsh-git-history-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 2px 14px 12px; }
.dsh-git-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-action.is-ghost {
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dsh-git-action.is-ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-action.is-primary {
  border: 1px solid transparent;
  background: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.dsh-git-action.is-primary:hover:not(:disabled) { opacity: 0.9; }
.dsh-git-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-action:disabled { opacity: 0.45; cursor: default; }
.dsh-git-merge-select {
  height: 28px;
  max-width: 180px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.dsh-git-merge-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-merge-select:disabled { opacity: 0.45; cursor: default; }
.dsh-git-notice {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 4px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  overflow-wrap: anywhere;
}
.dsh-git-notice.is-ok { color: var(--dsw-alias-state-success-primary); }
.dsh-git-notice.is-warn { color: var(--dsw-alias-state-warn-primary); }
.dsh-git-notice.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-git-notice-text { flex: 1; min-width: 0; }
.dsh-git-notice-action {
  flex: none;
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-notice-action:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-git-notice-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-notice-action:disabled { opacity: 0.45; cursor: default; }
.dsh-git-body { display: flex; flex: 1; min-height: 0; }
.dsh-git-changes {
  display: flex;
  flex-direction: column;
  flex: none;
  min-height: 0;
}
.dsh-git-resize {
  flex: none;
  width: 5px;
  margin-left: -3px;
  cursor: col-resize;
  background: transparent;
  border-right: 1px solid var(--dsw-alias-border-l2);
  touch-action: none;
}
.dsh-git-resize:hover,
.dsh-git-resize:focus-visible {
  border-right-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: none;
}
.dsh-git-changes-head {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  flex: none;
  padding: 0 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.dsh-git-changes-count {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  letter-spacing: 0;
}
.dsh-git-file-list { flex: 1; min-height: 0; overflow: auto; padding: 4px 0; }
.dsh-git-section {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  margin: 2px 0;
  padding: 0 10px;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.dsh-git-section.is-staged {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-success-primary);
}
.dsh-git-section.is-unstaged {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-git-section.is-untracked {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-business-primary);
}
.dsh-git-section .dsh-git-changes-count { margin-left: auto; }
.dsh-git-dir-row {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  height: 26px;
  padding-right: 8px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
}
.dsh-git-dir-row:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-git-dir-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-dir-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-git-dir-count { flex: none; font-variant-numeric: tabular-nums; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dsh-git-dir-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  opacity: 0.65;
}
.dsh-git-dir-row:hover .dsh-git-dir-action,
.dsh-git-dir-action:focus-visible { opacity: 1; }
.dsh-git-dir-action:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-dir-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-dir-action:disabled { opacity: 0.4; cursor: default; }
.dsh-git-chevron { flex: none; transition: transform 120ms var(--ds-ease-in-out); }
.dsh-git-chevron.is-open { transform: rotate(90deg); }
@media (prefers-reduced-motion: reduce) { .dsh-git-chevron, .dsh-git-history-graph path { transition: none; } }
.dsh-git-view-toggle { display: flex; align-items: center; gap: 2px; margin-left: auto; }
.dsh-git-view-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-view-button:hover { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-view-button.is-active {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 -2px 0 var(--dsw-alias-state-success-primary);
}
.dsh-git-view-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-file-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 28px;
  padding: 0 2px 0 8px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  text-align: left;
}
.dsh-git-file-row:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-git-file-row.is-picked {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
}
.dsh-git-file-row.is-selected {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 2px 0 0 var(--dsw-alias-state-success-primary);
}
.dsh-git-file-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-file-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-left: auto;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  line-height: 1;
  opacity: 0.65;
}
.dsh-git-file-row:hover .dsh-git-file-action,
.dsh-git-file-action:focus-visible { opacity: 1; }
.dsh-git-file-action:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-file-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-file-action:disabled { opacity: 0.4; cursor: default; }
.dsh-git-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  box-sizing: border-box;
  width: 16px;
  height: 16px;
  border-radius: 9999px;
  background: color-mix(in srgb, currentColor 16%, transparent);
  font-size: 10px;
  line-height: 1;
  font-weight: 700;
  text-align: center;
}
.dsh-git-status.is-M { color: var(--dsw-alias-state-warn-primary); }
.dsh-git-status.is-A, .dsh-git-status.is-\\? { color: var(--dsw-alias-state-success-primary); }
.dsh-git-status.is-D { color: var(--dsw-alias-state-error-primary, #f07178); }
.dsh-git-status.is-R, .dsh-git-status.is-C { color: var(--dsw-alias-state-business-primary); }
.dsh-git-status.is-U { color: var(--dsw-alias-state-warn-primary); }
.dsh-git-status.is-T { color: var(--dsw-alias-state-idle-primary); }
.dsh-git-status svg { display: block; }
.dsh-git-staged-mark { display: inline-flex; flex: none; color: var(--dsw-alias-state-success-primary); }
.dsh-git-file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-git-file-dir { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dsh-git-counts { flex: none; font-family: var(--ds-font-family-code, ui-monospace, monospace); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }

.dsh-git-bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 6px 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-3);
}
.dsh-git-bulk-count {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}
.dsh-git-bulk-button {
  flex: none;
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-bulk-button.is-add { background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); }
.dsh-git-bulk-button.is-reset { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-git-bulk-button:hover { opacity: 0.9; }
.dsh-git-bulk-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-bulk-button:disabled { opacity: 0.45; cursor: default; }
.dsh-git-bulk-clear {
  flex: none;
  height: 24px;
  padding: 0 6px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-bulk-clear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-bulk-clear:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }

.dsh-git-commit-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: none;
  padding: 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-git-quick { display: flex; align-items: center; gap: 12px; flex: none; }
.dsh-git-quick-button {
  height: 20px;
  padding: 0 2px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-quick-button.is-add { color: var(--dsw-alias-state-success-primary); }
.dsh-git-quick-button:hover { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-quick-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-quick-button:disabled { opacity: 0.4; cursor: default; }
.dsh-git-commit-row { display: flex; align-items: center; gap: 6px; }
.dsh-git-commit-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.dsh-git-commit-input::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dsh-git-commit-input:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}
.dsh-git-primary-button {
  flex: none;
  height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-primary-button:hover:not(:disabled) { opacity: 0.9; }
.dsh-git-primary-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-primary-button:disabled { opacity: 0.5; cursor: default; }

.dsh-git-content { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.dsh-git-content-head {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  flex: none;
  padding: 0 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-content-status { width: auto; flex: none; padding: 0 6px; text-transform: uppercase; letter-spacing: 0.06em; }
.dsh-git-content-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  color: var(--dsw-alias-label-primary);
}
.dsh-git-mode { display: flex; align-items: center; gap: 2px; flex: none; }
.dsh-git-mode-button {
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-mode-button:hover { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dsh-git-mode-button.is-active {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 -2px 0 var(--dsw-alias-state-success-primary);
}
.dsh-git-mode-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-content-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  flex: none;
  padding: 0 10px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-git-bar-spacer { flex: 1; }
.dsh-git-edit-button {
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.dsh-git-edit-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); }
.dsh-git-edit-button.is-primary {
  border-color: transparent;
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
  font-weight: 600;
}
.dsh-git-edit-button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-edit-button:disabled { opacity: 0.5; cursor: default; }
.dsh-git-edit-button.is-on { background: var(--dsw-alias-bg-layer-3); border-color: var(--dsw-alias-border-l3); }

.dsh-git-diff { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; font-family: var(--ds-font-family-code, ui-monospace, monospace); font-size: 12px; line-height: 18px; }
.dsh-git-diff-row {
  flex: none;
  display: grid;
  /* Old line, new line, sign, code: the GitHub split-diff gutter. */
  grid-template-columns: 40px 40px 18px minmax(0, 1fr);
  min-width: min-content;
  white-space: pre;
  text-align: left;
  color: var(--dsw-alias-label-primary);
}
/* Diff colouring: tinted row, 3 px edge, tinted gutter on the changed side,
   so an added or deleted line reads even in a greyscale or low-contrast
   theme. Literal GitHub diff colours, not host tokens: a token that resolves
   to nothing makes the whole declaration invalid and the tint disappears. */
.dsh-git-diff-row.is-add {
  --dsh-diff-marker: #3fb950;
  background: rgba(63, 185, 80, 0.15);
  box-shadow: inset 3px 0 0 var(--dsh-diff-marker);
}
.dsh-git-diff-row.is-del {
  --dsh-diff-marker: #f85149;
  background: rgba(248, 81, 73, 0.15);
  box-shadow: inset 3px 0 0 var(--dsh-diff-marker);
}
.dsh-git-diff-row.is-meta, .dsh-git-diff-row.is-hunk { display: block; width: max-content; min-width: 100%; box-sizing: border-box; padding: 0 10px; }
.dsh-git-diff-row.is-meta { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-size: 11px; line-height: 16px; }
.dsh-git-diff-row.is-hunk {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-git-line-no {
  padding: 0 6px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  text-align: right;
  font-variant-numeric: tabular-nums;
  user-select: none;
}
/* Only the changed side's gutter is tinted and coloured, like GitHub. */
.dsh-git-diff-row.is-add .dsh-git-no-new {
  background: rgba(63, 185, 80, 0.30);
  color: var(--dsh-diff-marker);
}
.dsh-git-diff-row.is-del .dsh-git-no-old {
  background: rgba(248, 81, 73, 0.30);
  color: var(--dsh-diff-marker);
}
.dsh-git-line-sign { color: var(--dsw-alias-label-secondary); text-align: center; user-select: none; }
.dsh-git-diff-row.is-add .dsh-git-line-sign { color: var(--dsh-diff-marker); }
.dsh-git-diff-row.is-del .dsh-git-line-sign { color: var(--dsh-diff-marker); }
.dsh-git-line-text { padding-right: 12px; }
.dsh-git-edit-wrap { display: flex; flex: 1; min-height: 0; min-width: 0; overflow: hidden; text-align: left; }
.dsh-git-edit-gutter {
  flex: none;
  width: 44px;
  overflow: hidden;
  padding-top: 10px;
  padding-bottom: 10px;
  border-right: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  user-select: none;
}
.dsh-git-edit-line {
  height: 18px;
  padding: 0 6px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 11px;
  line-height: 18px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.dsh-git-edit-line.is-add {
  background: color-mix(in srgb, var(--dsw-alias-file-diff-added-marker, var(--dsw-alias-state-success-primary)) 18%, transparent);
  color: var(--dsw-alias-file-diff-added-marker, var(--dsw-alias-state-success-primary));
  box-shadow: inset 2px 0 0 var(--dsw-alias-file-diff-added-marker, var(--dsw-alias-state-success-primary));
}
.dsh-git-edit {
  flex: 1;
  min-width: 0;
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 10px 12px;
  border: none;
  outline: none;
  resize: none;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, 'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', ui-monospace, monospace);
  font-size: 12px;
  line-height: 18px;
  tab-size: 2;
  white-space: pre;
  overflow: auto;
}
.dsh-git-edit.is-wrap { white-space: pre-wrap; overflow-wrap: anywhere; }
.dsh-git-edit:focus-visible { box-shadow: inset 0 0 0 1px var(--dsw-alias-state-business-primary); }
.dsh-git-shiki { flex: 1; min-height: 0; overflow: auto; text-align: left; }
.dsh-git-shiki pre {
  margin: 0;
  padding: 10px 12px;
  overflow: visible;
  background: transparent !important;
  font-family: var(--ds-font-family-code, 'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', ui-monospace, monospace);
  font-size: 12px;
  line-height: 18px;
  tab-size: 2;
}
.dsh-git-shiki code { display: block; }
.dsh-git-shiki.is-wrap pre, .dsh-git-pre.is-wrap { white-space: pre-wrap; overflow-wrap: anywhere; }
.dsh-git-pre {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, 'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', ui-monospace, monospace);
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  tab-size: 2;
  white-space: pre;
}
.dsh-git-note {
  flex: none;
  padding: 12px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-align: left;
}
.dsh-git-note.dsh-git-error { color: var(--dsw-alias-state-error-primary, #f07178); }

.dsh-git-split-resize {
  flex: none;
  width: 7px;
  margin-left: -4px;
  cursor: col-resize;
  background: transparent;
  touch-action: none;
}
.dsh-git-split-resize:hover,
.dsh-git-split-resize:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover);
  outline: none;
}
.dsh-git-chat { position: relative; display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.dsh-git-chat > * { flex: 1; min-width: 0; min-height: 0; }
.dsh-git-chat-head {
  flex: none;
  display: flex;
  align-items: flex-end;
  min-height: 0;
  padding: 0 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-git-chat-sidebar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: 0 0 5px auto;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: none;
}
.dsh-git-chat-sidebar:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-chat-sidebar:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-git-chat-sidebar svg { width: 16px; height: 16px; }
.dsh-git-view-tabs { display: flex; gap: 24px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.dsh-git-view-tab {
  position: relative;
  border: none;
  background: none;
  padding: 12px 0 10px;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 13px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-git-view-tab:hover { color: var(--dsw-alias-label-primary); }
.dsh-git-view-tab:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsh-git-view-tab:after {
  content: '';
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2px;
  border-radius: 2px;
  background: transparent;
}
.dsh-git-view-tab.is-active { color: var(--dsw-alias-state-business-primary); }
.dsh-git-view-tab.is-active:after { background: var(--dsw-alias-state-business-primary); }
.dsh-git-palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 12vh 16px 16px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 60%, transparent);
}
.dsh-git-palette {
  display: flex;
  flex-direction: column;
  width: min(720px, 100%);
  max-height: 68vh;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-3);
  box-shadow: 0 16px 40px color-mix(in srgb, var(--dsw-alias-bg-base) 70%, transparent);
  overflow: hidden;
  text-align: left;
}
.dsh-git-palette-modes { display: flex; gap: 2px; padding: 8px 10px 0; }
.dsh-git-palette-mode {
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  cursor: pointer;
}
.dsh-git-palette-mode:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-git-palette-mode.is-active { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-success-primary); }
.dsh-git-palette-mode:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-palette-input {
  flex: none;
  height: 36px;
  margin: 8px 10px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  outline: none;
}
.dsh-git-palette-input:focus { border-color: var(--dsw-alias-state-business-primary); }
.dsh-git-palette-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dsh-git-palette-list { display: flex; flex-direction: column; min-height: 0; overflow: auto; padding: 0 6px 6px; }
.dsh-git-palette-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  width: 100%;
  min-height: 28px;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}
.dsh-git-palette-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-git-palette-row.is-active { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-git-palette-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-git-palette-badge { display: inline-flex; flex: none; }
.dsh-git-palette-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-git-palette-dir { color: var(--dsw-alias-label-tertiary); }
.dsh-git-palette-counts { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 11px; font-variant-numeric: tabular-nums; }
.dsh-git-palette-line {
  flex: none;
  min-width: 40px;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 11px;
  text-align: right;
}
.dsh-git-palette-text {
  flex: 2 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 11px;
  line-height: 18px;
}
.dsh-git-palette-note { padding: 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dsh-git-palette-foot {
  flex: none;
  display: flex;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
/* The chat needs the room; below this the code pane steps out of the way. */
@container (max-width: 900px) {
  .dsh-git-code { display: none; }
  .dsh-git-split-resize { display: none; }
}
`

/**
 * Render the Git split for one Session.
 * @param props - slot props: translator, session binding, selector hooks, factory renderer.
 * @returns the split workbench, or the chat alone while the repo check runs.
 */
export function GitSplit({
  t, sessionId, useSession, useSessions, useConversation, renderFactorySlot, views, onToggleSidebar, isSidebarOpen, onEditorKeys, onOpenSession,
}: GitSplitProps) {
  const useSessionHook = typeof useSession === 'function' ? useSession : useAbsent
  const useSessionsHook = typeof useSessions === 'function' ? useSessions : useAbsent
  const useConversationHook = typeof useConversation === 'function' ? useConversation : useAbsent

  const session = useSessionHook((value: any) => value)
  const conversation = useConversationHook((value: any) => value)
  const summaryBlank = useSessionsHook((state: any) => sessionId === undefined ? undefined : state?.byId?.[sessionId]?.blank)
  const cwd = useSessionsHook((state: any) => sessionId === undefined ? undefined : state?.byId?.[sessionId]?.cwd)

  const shellPhase = phaseOf(session, conversation)
  const openState = session?.openState
  // Same settling exemption as the shipped main panel: a known-blank Session
  // can only land on the hero, so hold the composer instead of flashing it.
  const settling = sessionId !== undefined && shellPhase === 'blank' && openState === 'loading' && summaryBlank !== true
  const hero = sessionId === undefined || (shellPhase === 'blank' && (openState === 'open' || summaryBlank === true))
  const phase = settling ? 'settling' : hero ? 'hero' : 'active'

  const [repo, setRepo] = React.useState<RepoInfo | null | undefined>(undefined)
  const projectLogos = useProjectLogos()
  const [revision, setRevision] = React.useState<'current' | string>('current')
  const [files, setFiles] = React.useState<GitFile[] | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [mode, setMode] = React.useState<'changes' | 'file'>('changes')
  const [diff, setDiff] = React.useState<{ text: string; truncated?: boolean; error?: string } | null>(null)
  const [file, setFile] = React.useState<FileInfo | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [version, setVersion] = React.useState(0)
  const [message, setMessage] = React.useState('')
  const [busy, setBusy] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<Notice | null>(null)
  const [viewMode, setViewMode] = React.useState<'flat' | 'tree'>('flat')
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set())
  const [mergeTarget, setMergeTarget] = React.useState('')
  const [rebaseChoices, setRebaseChoices] = React.useState<string[] | null>(null)
  const rebaseMenuRef = React.useRef<HTMLDivElement | null>(null)
  const [editing, setEditing] = React.useState(false)
  const [wrap, setWrap] = React.useState(false)
  const [draft, setDraft] = React.useState('')
  const [editMtime, setEditMtime] = React.useState<number | undefined>(undefined)
  const [editHistory, setEditHistory] = React.useState<{ past: string[]; future: string[] }>({ past: [], future: [] })
  const [fileHtml, setFileHtml] = React.useState<string | null>(null)
  const [diffTokens, setDiffTokens] = React.useState<{ old: HighToken[][]; next: HighToken[][] } | null>(null)
  const [changesWidth, setChangesWidth] = React.useState(264)
  const drag = React.useRef<{ x: number; width: number } | null>(null)
  const [splitWidth, setSplitWidth] = React.useState(58)
  const [chatView, setChatView] = React.useState('chat')
  const splitDrag = React.useRef<{ x: number; percent: number; width: number } | null>(null)
  const railRef = React.useRef<HTMLDivElement | null>(null)
  const fileKeyRef = React.useRef('')
  // Multi-select: `picked` holds `group:path` keys, `anchor` is the Shift base.
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set())
  const anchorRef = React.useRef<string | null>(null)
  const visibleRef = React.useRef<Array<{ key: string; group: FileGroup; path: string }>>([])
  const [palette, setPalette] = React.useState<PaletteState | null>(null)
  const [grep, setGrep] = React.useState<GrepState>({ hits: [], loading: false, error: null, truncated: false })
  const [jumpLine, setJumpLine] = React.useState<number | null>(null)
  const paneRef = React.useRef<HTMLDivElement | null>(null)
  const paneHover = React.useRef(false)
  const paletteActiveRef = React.useRef<HTMLButtonElement | null>(null)
  const fileScrollRef = React.useRef<HTMLElement | null>(null)
  const editRef = React.useRef<HTMLTextAreaElement | null>(null)
  const gutterRef = React.useRef<HTMLDivElement | null>(null)
  const [activeTab, setActiveTab] = React.useState('code')
  const [editorTabs, setEditorTabs] = React.useState<EditorTab[]>([])
  const [editorMenu, setEditorMenu] = React.useState(false)
  const [editorChoices, setEditorChoices] = React.useState<EditorChoice[] | null>(null)
  const [editorBusy, setEditorBusy] = React.useState<string | null>(null)
  const [editorError, setEditorError] = React.useState<string | null>(null)
  const editorMenuRef = React.useRef<HTMLDivElement | null>(null)
  const [issues, setIssues] = React.useState<IssueRow[] | null>(null)
  const [issuesUser, setIssuesUser] = React.useState('')
  const [issuesError, setIssuesError] = React.useState<string | null>(null)
  const [issuesReload, setIssuesReload] = React.useState(0)
  // Which right-hand panel the Issues tab shows: an issue, or neither.
  const [issuePanel, setIssuePanel] = React.useState<'detail' | null>(null)
  const [issueMode, setIssueMode] = React.useState<'kanban' | 'list'>('list')
  const [issueDetail, setIssueDetail] = React.useState<IssueDetail | null>(null)
  // One composer line per field: the first line is the title, the rest the description.
  const [issueDraft, setIssueDraft] = React.useState('')
  const [issueCycles, setIssueCycles] = React.useState<string[]>([])
  const [issueLabelOptions, setIssueLabelOptions] = React.useState<string[]>([])
  const [issueCurrentCycle, setIssueCurrentCycle] = React.useState('')
  const [issueCycleNext, setIssueCycleNext] = React.useState<string[]>([])
  const [issueTitleDraft, setIssueTitleDraft] = React.useState('')
  // The issue description is git-bug's first comment; edited as a textarea so newlines survive.
  const [issueBodyDraft, setIssueBodyDraft] = React.useState('')
  const [issueEditingComment, setIssueEditingComment] = React.useState<string | null>(null)
  const [issueCommentDraft, setIssueCommentDraft] = React.useState('')
  const [issueLabelDraft, setIssueLabelDraft] = React.useState('')
  const [issueComment, setIssueComment] = React.useState('')
  const [issueConfirmDelete, setIssueConfirmDelete] = React.useState(false)
  const [issueAi, setIssueAi] = React.useState<Record<string, IssueAi>>({})
  const [issueCycleFilter, setIssueCycleFilter] = React.useState('')
  const [issueBusy, setIssueBusy] = React.useState<string | null>(null)
  const onEditorKeysRef = React.useRef(onEditorKeys)
  onEditorKeysRef.current = onEditorKeys
  const editorKeysRef = React.useRef(false)
  const repoCwd = typeof cwd === 'string' && cwd !== '' ? cwd : undefined
  // Read on every render; the 3 s poll re-renders, so toggles from the shell land within it.
  const sidebarOpen = typeof isSidebarOpen === 'function' && isSidebarOpen()

  // An editor iframe takes the keyboard: DSH stops intercepting shortcuts until it blurs.
  const setEditorKeys = (captured: boolean): void => {
    if (editorKeysRef.current === captured) return
    editorKeysRef.current = captured
    try {
      onEditorKeysRef.current?.(captured)
    } catch {
      // No shortcut service in this composition.
    }
  }

  React.useEffect(() => () => {
    try {
      onEditorKeysRef.current?.(false)
    } catch {
      // Already gone.
    }
  }, [])

  // Every Session opens its chat on Chat, whatever the stored View preference.
  React.useEffect(() => {
    setChatView('chat')
    // The previous Session's editor tabs are hidden, not unmounted.
    setActiveTab('code')
  }, [sessionId])

  // A different folder starts a clean pane; a refresh keeps the current one.
  React.useEffect(() => {
    setRepo(undefined)
    setRevision('current')
    setSelected(null)
    setMessage('')
    setNotice(null)
    setMergeTarget('')
    setRebaseChoices(null)
    setPalette(null)
    setJumpLine(null)
    setPicked(new Set())
    anchorRef.current = null
    setActiveTab('code')
    // Editor tabs stay mounted: an unmounted iframe drops its WebSocket, and
    // ttyd kills nvim when the last client leaves. The Host keeps one process
    // per editor and Session, so each Session gets its own editor.
    setEditorMenu(false)
    setEditorError(null)
    setEditorKeys(false)
  }, [repoCwd])

  // Editors are listed on demand: a closed menu must not poll the host.
  React.useEffect(() => {
    if (!editorMenu) return () => {}
    let live = true
    void fetch('/dsh-workspace/editors')
      .then((response) => response.json())
      .then((data) => {
        if (live) {
          const editors = data !== null && typeof data === 'object' && Array.isArray(data.editors) ? data.editors : []
          setEditorChoices(editors.filter((editor: EditorChoice) => !HIDDEN_EDITOR_IDS.has(editor.id)))
        }
      })
      .catch(() => { if (live) setEditorChoices([]) })
    return () => { live = false }
  }, [editorMenu])

  React.useEffect(() => {
    if (!editorMenu) return () => {}
    const close = (event: PointerEvent): void => {
      if (editorMenuRef.current !== null && !editorMenuRef.current.contains(event.target as Node)) {
        setEditorMenu(false)
      }
    }
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setEditorMenu(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [editorMenu])

  React.useEffect(() => {
    if (rebaseChoices === null) return () => {}
    const close = (event: PointerEvent): void => {
      if (rebaseMenuRef.current !== null && !rebaseMenuRef.current.contains(event.target as Node)) {
        setRebaseChoices(null)
      }
    }
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setRebaseChoices(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [rebaseChoices])

  // The Issues tab reads its list on first show; that read also lets the Host
  // mint the one git-bug identity when the repository has none yet.
  React.useEffect(() => {
    if (activeTab !== 'issues' || repoCwd === undefined) return () => {}
    let live = true
    setIssues(null)
    setIssuesError(null)
    void fetchIssues({ cwd: repoCwd }).then((data) => {
      if (!live) return
      if (data?.available === false) {
        setIssues([])
        setIssuesError(t('issue.unavailable'))
        return
      }
      setIssues(Array.isArray(data?.issues) ? data.issues : [])
      setIssuesUser(typeof data?.user === 'string' ? data.user : '')
      setIssueCycles(Array.isArray(data?.cycles) ? data.cycles : [])
      setIssueCurrentCycle(typeof data?.cycle === 'string' ? data.cycle : '')
      setIssueCycleNext(Array.isArray(data?.cycleNext) ? data.cycleNext : [])
      setIssueLabelOptions(Array.isArray(data?.labels) ? data.labels : [])
      setIssueAi(data?.ai !== null && typeof data?.ai === 'object' ? data.ai as Record<string, IssueAi> : {})
    }, (error) => {
      if (!live) return
      setIssues([])
      setIssuesError(error instanceof Error ? error.message : String(error))
    })
    return () => { live = false }
  }, [activeTab, repoCwd, issuesReload])

  // A different folder starts with no issue open.
  React.useEffect(() => {
    setIssuePanel(null)
    setIssueDetail(null)
    setIssueTitleDraft('')
    setIssueEditingComment(null)
  }, [repoCwd])

  // While an agent works, settle its badge without a manual refresh.
  React.useEffect(() => {
    if (activeTab !== 'issues') return () => {}
    if (!Object.values(issueAi).some((ai) => ai.status === 'working')) return () => {}
    const timer = setInterval(() => setIssuesReload((value) => value + 1), 5000)
    return () => clearInterval(timer)
  }, [activeTab, issueAi])

  const openEditor = (editor: EditorChoice): void => {
    if (editor.available !== true || editorBusy !== null) return
    setEditorBusy(editor.id)
    setEditorError(null)
    void fetch('/dsh-workspace/editors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'start', editor: editor.id, cwd: repoCwd, session: sessionId ?? '' }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : String(response.status))
        if (data.native === true) {
          setNotice({ kind: 'ok', text: t('editor.nativeOpened', { label: data.label ?? editor.label }) })
          setEditorMenu(false)
          return
        }
        if (typeof data.url !== 'string') throw new Error('no editor URL')
        const owner = sessionId ?? ''
        const key = editorTabKey(owner, editor.id)
        setEditorTabs((tabs) => tabs.some((tab) => editorTabKey(tab.session, tab.id) === key)
          ? tabs
          : [...tabs, { id: editor.id, label: editor.label, icon: editor.icon, color: editor.color, url: data.url, session: owner }])
        setActiveTab(key)
        setEditorMenu(false)
      })
      .catch((failure) => setEditorError(failure instanceof Error ? failure.message : String(failure)))
      .finally(() => setEditorBusy(null))
  }

  const failIssues = (error: unknown): void => {
    setIssuesError(error instanceof Error ? error.message : String(error))
  }

  const openIssueDetail = (issue: IssueRow): void => {
    if (repoCwd === undefined || issueBusy !== null) return
    setIssueBusy('show')
    setIssuesError(null)
    void fetchIssues({ op: 'show', id: issue.id, cwd: repoCwd })
      .then((data) => {
        if (data?.issue === undefined) return
        setIssueDetail(data.issue as IssueDetail)
        setIssuePanel('detail')
        setIssueTitleDraft((data.issue as IssueDetail).title)
        setIssueBodyDraft((data.issue as IssueDetail).comments[0]?.message ?? '')
        setIssueEditingComment(null)
        setIssueLabelDraft('')
        setIssueConfirmDelete(false)
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const createIssue = (): void => {
    if (repoCwd === undefined || issueBusy !== null) return
    // The composer is a prompt: first line is the title, the rest the description.
    const [first = '', ...rest] = issueDraft.trim().split('\n')
    const title = first.trim().slice(0, 200)
    if (title === '') {
      setIssuesError(t('issue.required'))
      return
    }
    setIssueBusy('new')
    setIssuesError(null)
    void postIssues({ op: 'new', cwd: repoCwd, title, message: rest.join('\n').trim() })
      .then((data) => {
        if (Array.isArray(data?.issues)) setIssues(data.issues)
        setIssueDraft('')
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const addIssueComment = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    const message = issueComment.trim()
    if (message === '') return
    setIssueBusy('comment')
    setIssuesError(null)
    void postIssues({ op: 'comment', cwd: repoCwd, id: issueDetail.id, message })
      .then((data) => {
        if (data?.issue !== undefined) setIssueDetail(data.issue as IssueDetail)
        setIssueComment('')
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const moveIssueStatus = (issue: IssueRow, status: 'open' | 'closed'): void => {
    if (repoCwd === undefined || issueBusy !== null || issue.status === status) return
    setIssueBusy('status:' + issue.id)
    setIssuesError(null)
    void postIssues({ op: 'status', cwd: repoCwd, id: issue.id, status })
      .then((data) => {
        const updated = data?.issue as IssueDetail | undefined
        setIssues((rows) => rows === null
          ? rows
          : rows.map((row) => row.id === issue.id ? { ...row, status: updated?.status ?? status } : row))
        if (updated !== undefined && issueDetail?.id === issue.id) setIssueDetail(updated)
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const setIssueStatus = (status: 'open' | 'closed'): void => {
    if (issueDetail !== null) moveIssueStatus(issueDetail, status)
  }

  const applyIssue = (updated: IssueDetail | undefined): void => {
    if (updated === undefined) return
    setIssueDetail(updated)
    setIssues((rows) => rows === null
      ? rows
      : rows.map((row) => row.id === updated.id
        ? { ...row, title: updated.title, status: updated.status, labels: updated.labels }
        : row))
    setIssueLabelOptions((options) => [...new Set([...options, ...updated.labels])].sort((left, right) => left.localeCompare(right)))
  }

  const saveIssueTitle = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    const title = issueTitleDraft.trim().slice(0, 200)
    if (title === '' || title === issueDetail.title) {
      setIssueTitleDraft(issueDetail.title)
      return
    }
    const fallback = issueDetail.title
    setIssueBusy('title')
    setIssuesError(null)
    void postIssues({ op: 'title', cwd: repoCwd, id: issueDetail.id, title })
      .then((data) => { applyIssue(data?.issue as IssueDetail | undefined) }, (error) => {
        setIssueTitleDraft(fallback)
        failIssues(error)
      })
      .finally(() => setIssueBusy(null))
  }

  const saveIssueBody = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    const first = issueDetail.comments[0]
    const message = issueBodyDraft.trim()
    // git-bug refuses an empty comment edit, so clearing leaves the description as it was.
    if (first === undefined || first.id === '' || message === '' || message === first.message) {
      setIssueBodyDraft(first?.message ?? '')
      return
    }
    setIssueBusy('body')
    setIssuesError(null)
    void postIssues({ op: 'commentEdit', cwd: repoCwd, id: issueDetail.id, commentId: first.id, message })
      .then((data) => { applyIssue(data?.issue as IssueDetail | undefined) }, (error) => {
        setIssueBodyDraft(first.message)
        failIssues(error)
      })
      .finally(() => setIssueBusy(null))
  }

  const saveIssueComment = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueEditingComment === null || issueBusy !== null) return
    const message = issueCommentDraft.trim()
    const original = issueDetail.comments.find((comment) => comment.id === issueEditingComment)?.message ?? ''
    if (message === '' || message === original) {
      setIssueEditingComment(null)
      setIssueCommentDraft('')
      return
    }
    setIssueBusy('commentEdit')
    setIssuesError(null)
    void postIssues({ op: 'commentEdit', cwd: repoCwd, id: issueDetail.id, commentId: issueEditingComment, message })
      .then((data) => {
        applyIssue(data?.issue as IssueDetail | undefined)
        setIssueEditingComment(null)
        setIssueCommentDraft('')
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const startIssueAi = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    setIssueBusy('start')
    setIssuesError(null)
    void postIssues({ op: 'start', cwd: repoCwd, id: issueDetail.id })
      .then((data) => {
        const ai = data?.ai as IssueAi | undefined
        if (ai === undefined) return
        setIssueAi((current) => ({ ...current, [issueDetail.id]: ai }))
        onOpenSession?.(ai.sessionId)
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const writeIssueLabel = (label: string, action: 'add' | 'remove'): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    setIssueBusy('label')
    setIssuesError(null)
    void postIssues({ op: 'label', cwd: repoCwd, id: issueDetail.id, label, action })
      .then((data) => applyIssue(data?.issue as IssueDetail | undefined), failIssues)
      .finally(() => setIssueBusy(null))
  }

  /** Replace every label under one prefix, the way Linear edits a property. */
  const setIssueLabelValue = (prefix: string, label: string): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    const removals = issueDetail.labels.filter((existing) => existing.startsWith(prefix) && existing !== label)
    if (label !== '' && issueDetail.labels.includes(label)) return
    if (removals.length === 0 && label === '') return
    const cwd = repoCwd
    const id = issueDetail.id
    const busy = 'label:' + prefix
    setIssueBusy(busy)
    setIssuesError(null)
    void (async () => {
      let payload: any
      for (const existing of removals) {
        payload = await postIssues({ op: 'label', cwd, id, label: existing, action: 'remove' })
      }
      if (label !== '') payload = await postIssues({ op: 'label', cwd, id, label, action: 'add' })
      applyIssue(payload?.issue as IssueDetail | undefined)
    })().catch(failIssues).finally(() => {
      setIssueBusy((current) => current === busy ? null : current)
    })
  }

  const deleteIssue = (): void => {
    if (repoCwd === undefined || issueDetail === null || issueBusy !== null) return
    const id = issueDetail.id
    setIssueBusy('delete')
    setIssuesError(null)
    void postIssues({ op: 'delete', cwd: repoCwd, id })
      .then((data) => {
        if (Array.isArray(data?.issues)) setIssues(data.issues)
        setIssueDetail(null)
        setIssuePanel(null)
        setIssueConfirmDelete(false)
        setIssueEditingComment(null)
      }, failIssues)
      .finally(() => setIssueBusy(null))
  }

  const closeEditorTab = (key: string): void => {
    setEditorKeys(false)
    setEditorTabs((tabs) => tabs.filter((tab) => editorTabKey(tab.session, tab.id) !== key))
    setActiveTab((current) => current === key ? 'code' : current)
  }

  React.useEffect(() => {
    if (repoCwd === undefined) {
      setRepo(null)
      return () => {}
    }
    let live = true
    void fetchGit({ op: 'repo', cwd: repoCwd })
      .then((data) => {
        if (!live) return
        if (typeof data.root !== 'string') {
          setRepo(null)
          return
        }
        setRepo({
          root: data.root,
          name: String(data.name ?? ''),
          branch: String(data.branch ?? ''),
          head: typeof data.head === 'string' ? data.head : '',
          commits: Array.isArray(data.commits) ? data.commits : [],
        })
      })
      .catch(() => { if (live) setRepo(null) })
    return () => { live = false }
  }, [repoCwd, version])

  // Poll while visible so the pane matches the filesystem without a click.
  // shortcut: 3 s polling, replace with fs.watch/SSE if latency or load matters.
  React.useEffect(() => {
    if (repoCwd === undefined) return () => {}
    const tick = (): void => {
      if (document.visibilityState === 'visible') setVersion((value) => value + 1)
    }
    const timer = window.setInterval(tick, AUTO_REFRESH_MS)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [repoCwd])

  // A notice reports the last action only; it clears itself after a minute,
  // except an actionable warning, which stays until the retry or the next action.
  React.useEffect(() => {
    if (notice === null || notice.kind === 'warn') return () => {}
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  // Ref writes push at once; the poll above remains the fallback if SSE drops.
  React.useEffect(() => {
    if (repoCwd === undefined || repo?.root === undefined) return () => {}
    const source = new EventSource('/dsh-workspace/git?op=watch&cwd=' + encodeURIComponent(repoCwd))
    source.onmessage = () => setVersion((value) => value + 1)
    return () => source.close()
  }, [repoCwd, repo?.root])

  // Oldest commit sits on the left, so open at the newest end where HEAD and the
  // working tree live. Keying on HEAD too re-pins the rail when a commit lands
  // without changing the 32-commit window length.
  React.useEffect(() => {
    const rail = railRef.current
    if (rail !== null) rail.scrollLeft = rail.scrollWidth
  }, [repo?.root, repo?.head, repo?.commits[0]?.hash])

  React.useEffect(() => {
    if (repoCwd === undefined || repo === null || repo === undefined) {
      fileKeyRef.current = ''
      setFiles(null)
      return () => {}
    }
    let live = true
    const key = repo.root + '|' + revision
    const fresh = fileKeyRef.current !== key
    if (fresh) {
      fileKeyRef.current = key
      setFiles(null)
      setDiff(null)
      setFile(null)
    }
    setLoading(true)
    void fetchGit({ op: 'changes', cwd: repoCwd, rev: revision })
      .then((data) => {
        if (!live) return
        const list: GitFile[] = Array.isArray(data.files) ? data.files : []
        setFiles(list)
        const first = list.find((change) => change.status !== 'D') ?? list[0]
        setSelected((current) => list.some((entry) => entry.path === current)
          ? current
          : first?.path ?? null)
        if (fresh && first !== undefined && first.status === '?') setMode('file')
      })
      .catch(() => { if (live) setFiles([]) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [repo?.root, repoCwd, revision, version])

  React.useEffect(() => {
    if (repoCwd === undefined || selected === null) {
      setDiff(null)
      setFile(null)
      return () => {}
    }
    let live = true
    if (mode === 'file') {
      setDiff(null)
      void fetchGit({ op: 'file', cwd: repoCwd, rev: revision, path: selected })
        .then((data) => { if (live) setFile(data) })
        .catch((error) => { if (live) setFile({ error: error instanceof Error ? error.message : String(error) }) })
      return () => { live = false }
    }
    setFile(null)
    void fetchGit({ op: 'diff', cwd: repoCwd, rev: revision, path: selected })
      .then((data) => { if (live) setDiff({ text: String(data.diff ?? ''), truncated: data.truncated === true }) })
      .catch((error) => { if (live) setDiff({ text: '', error: error instanceof Error ? error.message : String(error) }) })
    return () => { live = false }
  }, [repoCwd, revision, selected, mode, version])

  // Highlight the selected file and diff after their text arrives. The string
  // deps keep the 3 s auto-refresh from re-tokenizing unchanged content.
  React.useEffect(() => {
    setFileHtml(null)
    if (file === null || file.content === undefined || selected === null) return () => {}
    if ((file.size ?? file.content.length) > HIGHLIGHT_MAX) return () => {}
    let live = true
    void highlightHtml(file.content, selected)
      .then((html) => { if (live) setFileHtml(html) })
      .catch(() => {})
    return () => { live = false }
  }, [file?.content, selected])

  React.useEffect(() => {
    setDiffTokens(null)
    if (diff === null || diff.text.trim() === '' || selected === null) return () => {}
    const sides = diffSides(parseUnifiedDiff(diff.text).slice(0, DIFF_ROW_LIMIT))
    if (sides.old.lines.length === 0 && sides.next.lines.length === 0) return () => {}
    let live = true
    void Promise.all([
      sides.old.lines.length === 0 ? Promise.resolve(null) : highlightLines(sides.old.lines.join('\n'), selected),
      sides.next.lines.length === 0 ? Promise.resolve(null) : highlightLines(sides.next.lines.join('\n'), selected),
    ]).then(([old, next]) => {
      if (!live || (old === null && next === null)) return
      setDiffTokens({ old: old ?? [], next: next ?? [] })
    }).catch(() => {})
    return () => { live = false }
  }, [diff?.text, selected])

  // A new revision or file starts a clean buffer; the click handlers warn first.
  React.useEffect(() => {
    setEditing(false)
    setDraft('')
    setEditMtime(undefined)
    setEditHistory({ past: [], future: [] })
  }, [selected, revision])

  const discardEdits = (): boolean => {
    if (!editing) return true
    if (file !== null && draft === (file.content ?? '')) return true
    return window.confirm(t('git.discardEdits'))
  }

  const selectRevision = (next: 'current' | string): void => {
    if (next === revision) return
    if (!discardEdits()) return

    if (next === revision) return
    setRevision(next)
    setSelected(null)
    setDiff(null)
    setFile(null)
    setPicked(new Set())
    anchorRef.current = null
  }

  const refresh = (): void => { setVersion((value) => value + 1) }

  /** Open one palette choice: the file view, scrolled to a grep line. */
  const openChoice = (path: string, line?: number): void => {
    if (!discardEdits()) return
    const entry = files?.find((candidate) => candidate.path === path)
    setSelected(path)
    setMode(entry?.status === 'D' ? 'changes' : 'file')
    setJumpLine(line ?? null)
  }

  const openPalette = (): void => {
    if (files === null || files.length === 0) return
    setPalette({ mode: 'files', query: '', index: 0 })
  }

  // Only the files the left bar lists are searched; pressing Space opens the
  // finder from anywhere in the pane that is not a text field or editor.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && palette !== null) {
        setPalette(null)
        return
      }
      if (event.key !== ' ' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (palette !== null) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"], iframe') !== null) return
      const pane = paneRef.current
      const inside = pane !== null && (paneHover.current
        || (target instanceof Node && pane.contains(target))
        || (document.activeElement instanceof Node && pane.contains(document.activeElement)))
      if (!inside || files === null || files.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      openPalette()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [palette, files])

  // Grep runs on the Host, scoped to the changed files, after a short pause.
  React.useEffect(() => {
    if (palette === null || palette.mode !== 'grep') return () => {}
    const query = palette.query.trim()
    if (query === '') {
      setGrep({ hits: [], loading: false, error: null, truncated: false })
      return () => {}
    }
    let live = true
    setGrep((current) => ({ ...current, loading: true, error: null }))
    const timer = window.setTimeout(() => {
      void fetchGit({ op: 'grep', cwd: repoCwd ?? '', rev: revision, q: query })
        .then((data) => {
          if (!live) return
          const hits: GrepHit[] = Array.isArray(data.hits)
            ? data.hits.filter((hit: any) => typeof hit?.path === 'string' && typeof hit?.line === 'number')
            : []
          setGrep({ hits, loading: false, error: null, truncated: data.truncated === true })
        })
        .catch((error) => {
          if (!live) return
          setGrep({ hits: [], loading: false, error: error instanceof Error ? error.message : String(error), truncated: false })
        })
    }, 150)
    return () => { live = false; window.clearTimeout(timer) }
  }, [palette?.mode, palette?.query, repoCwd, revision])

  // Keep the highlighted palette row visible while the arrow keys move it.
  React.useEffect(() => {
    paletteActiveRef.current?.scrollIntoView({ block: 'nearest' })
  }, [palette?.index, palette?.mode, palette?.query])

  // A grep hit opens the file at its line. 18px is the code view's line height;
  // shortcut: exact for unwrapped text, drifts under Wrap.
  React.useEffect(() => {
    if (jumpLine === null || fileScrollRef.current === null) return
    fileScrollRef.current.scrollTop = Math.max(0, (jumpLine - 1) * 18 - 40)
  }, [jumpLine, file?.content, fileHtml])

  /** Run one working-tree action, then reload the pane from Git. */
  const write = (op: string, body: object): void => {
    if (repoCwd === undefined || busy !== null) return
    setBusy(op)
    setNotice(null)
    void postGit({ op, cwd: repoCwd }, body)
      .then((data) => {
        if (op === 'commit') {
          setMessage('')
          setNotice({ kind: 'ok', text: t('git.committed', { hash: String(data.hash ?? '') }) })
        }
        if (op === 'push') {
          const branch = String(data.branch ?? '')
          if (data.warning === 'no-upstream' && branch !== '') {
            setNotice({
              kind: 'warn',
              text: t('git.noUpstream', { branch }),
              action: {
                label: t('git.pushUpstream'),
                title: 'git push --set-upstream origin ' + branch,
                run: () => write('push', { upstream: true }),
              },
            })
            return
          }
          setNotice({ kind: 'ok', text: String(data.message ?? '') || t('git.pushed') })
        }
        if (op === 'fetch') setNotice({ kind: 'ok', text: String(data.message ?? '') || t('git.fetched') })
        if (op === 'merge') {
          setNotice({ kind: 'ok', text: String(data.message ?? '') || t('git.merged', { ref: String(data.ref ?? '') }) })
        }
        if (op === 'rebase') {
          if (data.warning === 'no-main') {
            setNotice({ kind: 'warn', text: t('git.rebaseNoTarget') })
            return
          }
          if (data.warning === 'ambiguous' && Array.isArray(data.targets)) {
            const targets = data.targets.filter((value: unknown): value is string => typeof value === 'string')
            if (targets.length > 0) {
              setRebaseChoices(targets)
              return
            }
          }
          setNotice({ kind: 'ok', text: String(data.message ?? '') || t('git.rebased', { ref: String(data.ref ?? '') }) })
        }
        if (op === 'write') {
          setEditing(false)
          setDraft('')
          setEditMtime(undefined)
          setEditHistory({ past: [], future: [] })
          setNotice({ kind: 'ok', text: t('git.saved') })
        }
        setVersion((value) => value + 1)
      })
      .catch((error) => setNotice({ kind: 'error', text: error instanceof Error ? error.message : String(error) }))
      .finally(() => setBusy(null))
  }

  const startEdit = (): void => {
    if (file === null || file.content === undefined) return
    setDraft(file.content)
    setEditMtime(file.mtime)
    setEditHistory({ past: [], future: [] })
    setMode('file')
    setEditing(true)
  }

  const cancelEdit = (): void => {
    setEditing(false)
    setDraft('')
    setEditMtime(undefined)
    setEditHistory({ past: [], future: [] })
  }

  const undoEdit = (): void => {
    const previous = editHistory.past[editHistory.past.length - 1]
    if (previous === undefined) return
    setDraft(previous)
    setEditHistory({
      past: editHistory.past.slice(0, -1),
      future: [...editHistory.future, draft],
    })
  }

  const redoEdit = (): void => {
    const next = editHistory.future[editHistory.future.length - 1]
    if (next === undefined) return
    setDraft(next)
    setEditHistory({
      past: [...editHistory.past, draft],
      future: editHistory.future.slice(0, -1),
    })
  }

  const saveEdit = (): void => {
    if (selected === null || file === null || !editing) return
    write('write', {
      path: selected,
      content: draft,
      ...(editMtime === undefined ? {} : { mtime: editMtime }),
    })
  }

  // Keep the gutter on the same line after a text change or mode switch.
  React.useEffect(() => {
    if (gutterRef.current === null) return
    if (editing && editRef.current !== null) gutterRef.current.scrollTop = editRef.current.scrollTop
    else gutterRef.current.scrollTop = 0
  }, [draft, editing, selected])

  const editAdded = React.useMemo(
    () => (editing ? addedLines(file?.content ?? '', draft) : []),
    [editing, file?.content, draft],
  )

  const commit = (): void => {
    const text = message.trim()
    if (text === '') {
      setNotice({ kind: 'error', text: t('git.commitEmpty') })
      return
    }
    write('commit', { message: text })
  }

  const tokenStyle = (token: HighToken): React.CSSProperties => ({
    ...(token.color === undefined ? {} : { color: token.color }),
    ...(token.fontStyle === undefined ? {} : {
      fontStyle: (token.fontStyle & 1) !== 0 ? 'italic' : undefined,
      fontWeight: (token.fontStyle & 2) !== 0 ? 700 : undefined,
      textDecoration: (token.fontStyle & 4) !== 0 ? 'underline' : undefined,
    }),
  })

  const tokenNodes = (tokens: HighToken[], key: string): React.ReactNode[] =>
    tokens.map((token, index) => h('span', { key: key + ':' + index, style: tokenStyle(token) }, token.text))

  const renderDiff = (): React.ReactNode => {
    if (diff === null) return h('div', { className: 'dsh-git-note' }, t('git.loading'))
    if (diff.error !== undefined) return h('div', { className: 'dsh-git-note dsh-git-error' }, diff.error)
    if (diff.text.trim() === '') return h('div', { className: 'dsh-git-note' }, t('git.noDiff'))
    const rows = parseUnifiedDiff(diff.text)
    const shown = rows.slice(0, DIFF_ROW_LIMIT)
    const sides = diffTokens === null ? null : diffSides(shown)
    const nodes = shown.map((row: DiffRow, index: number) => {
      if (row.kind === 'meta' || row.kind === 'hunk') {
        return h('div', { key: index, className: 'dsh-git-diff-row is-' + row.kind }, row.text)
      }
      const sign = row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' '
      const side = row.kind === 'del' ? 'old' : 'next'
      const lineIndex = sides === null ? undefined : sides[side].rowLine.get(index)
      const tokens = lineIndex === undefined || diffTokens === null ? undefined : diffTokens[side][lineIndex]
      return h('div', { key: index, className: 'dsh-git-diff-row is-' + row.kind },
        h('span', { className: 'dsh-git-line-no dsh-git-no-old' }, row.oldNo ?? ''),
        h('span', { className: 'dsh-git-line-no dsh-git-no-new' }, row.newNo ?? ''),
        h('span', { className: 'dsh-git-line-sign' }, sign),
        h('span', { className: 'dsh-git-line-text' },
          tokens === undefined ? row.text : tokenNodes(tokens, String(index))))
    })
    return h(React.Fragment, null,
      nodes,
      diff.truncated === true || rows.length > DIFF_ROW_LIMIT
        ? h('div', { className: 'dsh-git-note' }, t('git.truncated'))
        : null)
  }

  const renderFile = (): React.ReactNode => {
    if (file === null) return h('div', { className: 'dsh-git-note' }, t('git.loading'))
    if (file.error !== undefined) return h('div', { className: 'dsh-git-note dsh-git-error' }, file.error)
    if (file.binary === true) return h('div', { className: 'dsh-git-note' }, t('git.binary'))
    if (file.tooLarge === true) return h('div', { className: 'dsh-git-note' }, t('git.tooLarge'))

    // View and edit share one shell: gutter plus a code surface. Only the
    // surface swaps between highlighted Shiki HTML and the plain textarea.
    const text = editing ? draft : file.content ?? ''
    const lines = text.split('\n')
    // shortcut: gutter keeps one row per source line, so wrapped rows drift
    // against their line numbers; upgrade with per-visual-line numbers.
    const gutter = h('div', { className: 'dsh-git-edit-gutter', ref: gutterRef, 'aria-hidden': true },
      lines.map((_, index) => h('div', {
        key: index,
        className: 'dsh-git-edit-line' + (editing && editAdded[index] === true ? ' is-add' : ''),
      }, index + 1)))

    if (editing) {
      return h('div', { className: 'dsh-git-edit-wrap' }, gutter,
        h('textarea', {
          className: 'dsh-git-edit' + (wrap ? ' is-wrap' : ''),
          wrap: wrap ? 'soft' : 'off',
          ref: editRef,
          value: draft,
          spellCheck: false,
          autoCapitalize: 'off',
          autoCorrect: 'off',
          'aria-label': selected ?? '',
          onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => {
            const next = event.target.value
            setDraft(next)
            setEditHistory((current) => ({
              past: [...current.past, draft].slice(-200),
              future: [],
            }))
          },
          onScroll: (event: React.UIEvent<HTMLTextAreaElement>) => {
            if (gutterRef.current !== null) gutterRef.current.scrollTop = event.currentTarget.scrollTop
          },
          onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
            const key = event.key.toLowerCase()
            const mod = event.metaKey || event.ctrlKey
            if (mod && key === 's') {
              event.preventDefault()
              saveEdit()
              return
            }
            if (mod && key === 'z') {
              event.preventDefault()
              if (event.shiftKey) redoEdit()
              else undoEdit()
              return
            }
            if (mod && key === 'y') {
              event.preventDefault()
              redoEdit()
              return
            }
            if (event.key === 'Escape') cancelEdit()
          },
        }))
    }

    const syncGutter = (event: React.UIEvent<HTMLElement>): void => {
      if (gutterRef.current !== null) gutterRef.current.scrollTop = event.currentTarget.scrollTop
    }
    return h('div', { className: 'dsh-git-edit-wrap' }, gutter,
      fileHtml !== null
        ? h('div', { className: 'dsh-git-shiki' + (wrap ? ' is-wrap' : ''), tabIndex: 0, ref: fileScrollRef, 'aria-label': selected ?? '', onScroll: syncGutter },
            h('div', { dangerouslySetInnerHTML: { __html: fileHtml } }))
        : h('pre', { className: 'dsh-git-pre' + (wrap ? ' is-wrap' : ''), tabIndex: 0, ref: fileScrollRef, 'aria-label': selected ?? '', onScroll: syncGutter }, text))
  }

  const viewTabs = Array.isArray(views) ? views : []
  const activeView = viewTabs.some((tab) => tab.id === chatView)
    ? chatView
    : viewTabs.find((tab) => tab.id === 'chat')?.id ?? viewTabs[0]?.id ?? 'chat'

  const chat = typeof renderFactorySlot === 'function'
    // Embedded: the split pane is not the Conversation root, so only the embedded
    // body variant applies the active-phase composer seat (sticky at the floor).
    ? h(SplitViewContext.Provider, { value: activeView },
        renderFactorySlot(
          'conversation.content',
          { variant: 'embedded', phase, hero },
          { slots: EMBEDDED_CONTENT_SLOTS },
        ))
    : null

  const commits = repo?.commits ?? []
  const headHash = repo?.head ?? ''
  const change = files?.find((entry) => entry.path === selected) ?? null
  const current = revision === 'current'
  const activeCommit = current ? null : commits.find((commit) => commit.hash === revision) ?? null
  // Lanes stay `buildGraph`'s; the display runs oldest first, left to right.
  const historyCommits = commits.slice(0, HISTORY_LIMIT)
  const graph = buildGraph(historyCommits.map((entry) => ({ hash: entry.hash, parents: entry.parents ?? [] })))
  const laneByHash = new Map(graph.nodes.map((node) => [node.hash, node.lane]))
  const ordered = [...historyCommits].reverse()
  const dots = new Map(ordered.map((commit, index) => [commit.hash, {
    x: index * HISTORY_COL + HISTORY_DOT,
    y: HISTORY_TOP + (laneByHash.get(commit.hash) ?? 0) * HISTORY_LANE,
  }]))
  const graphHeight = HISTORY_TOP + Math.max(0, graph.lanes - 1) * HISTORY_LANE + 20
  const graphWidth = Math.max((ordered.length + 1) * HISTORY_COL, 1)
  const relatedEdges = graphSelectionEdges(graph, current ? headHash || null : revision)
  const edgePaths: Array<{ d: string; lane: number; dashed?: boolean; related?: boolean }> = []
  for (const edge of graph.edges) {
    const child = historyCommits[edge.fromRow]
    const parent = historyCommits[edge.toRow]
    const from = parent === undefined ? undefined : dots.get(parent.hash)
    const to = child === undefined ? undefined : dots.get(child.hash)
    if (from === undefined || to === undefined) continue
    const mid = (from.x + to.x) / 2
    edgePaths.push({
      lane: edge.toLane,
      related: relatedEdges?.has(edge.fromRow + ':' + edge.toRow) === true,
      d: 'M ' + from.x + ' ' + from.y + ' C ' + mid + ' ' + from.y + ', ' + mid + ' ' + to.y + ', ' + to.x + ' ' + to.y,
    })
  }
  const oldest = ordered[0]
  const oldestDot = oldest === undefined ? undefined : dots.get(oldest.hash)
  const oldestParent = oldest?.parents?.[0]
  if (oldestDot !== undefined && (oldestParent === undefined || !dots.has(oldestParent))) {
    edgePaths.push({
      lane: laneByHash.get(oldest.hash) ?? 0,
      related: relatedEdges !== undefined,
      d: 'M 0 ' + oldestDot.y + ' L ' + oldestDot.x + ' ' + oldestDot.y,
    })
  }
  // Uncommitted work is not a commit, so HEAD joins it with a dashed lane.
  const headDot = headHash === '' ? undefined : dots.get(headHash)
  const worktreeDot = headDot === undefined
    ? undefined
    : { x: ordered.length * HISTORY_COL + HISTORY_DOT, y: headDot.y }
  if (headDot !== undefined && worktreeDot !== undefined) {
    edgePaths.push({
      lane: laneByHash.get(headHash) ?? 0,
      related: relatedEdges !== undefined && (current || String(revision) === headHash),
      d: 'M ' + headDot.x + ' ' + headDot.y + ' L ' + worktreeDot.x + ' ' + worktreeDot.y,
      dashed: true,
    })
  }
  // Every ref a merge can name, minus the branch already checked out.
  const mergeRefs = [...new Set(commits.flatMap((entry) =>
    (entry.refs ?? []).filter((ref) => ref.name !== repo?.branch).map((ref) => ref.name)))]
  const stagedFiles = files === null || !current
    ? []
    : files.filter((entry) => entry.index !== undefined && entry.index !== ' ' && entry.index !== '?')
  const unstagedFiles = files === null
    ? []
    : current
      ? files.filter((entry) => entry.index !== '?' && entry.worktree !== undefined && entry.worktree !== ' ')
      : files
  const untrackedFiles = files === null || !current
    ? []
    : files.filter((entry) => entry.index === '?')

  const rowKey = (group: FileGroup, path: string): string => group + ':' + path
  const knownKeys = new Set<string>([
    ...stagedFiles.map((entry) => rowKey('staged', entry.path)),
    ...unstagedFiles.map((entry) => rowKey('unstaged', entry.path)),
    ...untrackedFiles.map((entry) => rowKey('untracked', entry.path)),
    ...(!current && files !== null ? files.map((entry) => rowKey('single', entry.path)) : []),
  ])
  const activePicked = new Set([...picked].filter((key) => knownKeys.has(key)))
  const pickedPaths = (group: FileGroup): string[] => [...activePicked]
    .filter((key) => key.startsWith(group + ':'))
    .map((key) => key.slice(group.length + 1))
  const addPicked = [...pickedPaths('unstaged'), ...pickedPaths('untracked')]
  const resetPicked = pickedPaths('staged')
  const visibleRows: Array<{ key: string; group: FileGroup; path: string }> = []
  visibleRef.current = visibleRows

  const clearPicked = (): void => {
    setPicked(new Set())
    anchorRef.current = null
  }

  const copyHash = (): void => {
    if (activeCommit === null) return
    if (navigator.clipboard === undefined) {
      setNotice({ kind: 'error', text: t('git.copyFailed') })
      return
    }
    void navigator.clipboard.writeText(activeCommit.hash)
      .then(() => setNotice({ kind: 'ok', text: t('git.copied') }))
      .catch((error) => setNotice({ kind: 'error', text: error instanceof Error ? error.message : String(error) }))
  }

  // The Issues tab: Open/Closed columns or one flat list, with an issue detail
  // (or the new-issue form) docked on the right of the pane.
  const cycleFiltered = issueCycleFilter === ''
    ? issues ?? []
    : (issues ?? []).filter((issue) => issue.labels.includes('cycle:' + issueCycleFilter))
  const sortedIssues = cycleFiltered.slice().sort((left, right) => right.created.localeCompare(left.created))
  const openCount = sortedIssues.filter((issue) => issue.status === 'open').length

  const issueCard = (issue: IssueRow): React.ReactNode => h('button', {
    key: issue.id,
    type: 'button',
    className: 'dsh-git-issue-card' + (issueBusy === 'status:' + issue.id ? ' is-busy' : ''),
    draggable: true,
    title: issue.title,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData('text/plain', issue.id)
      event.dataTransfer.effectAllowed = 'move'
    },
    onClick: () => openIssueDetail(issue),
  },
  h('span', { className: 'dsh-git-issue-card-title' }, issue.title),
  h('span', { className: 'dsh-git-issue-meta' },
    '#' + issue.short + (issue.author === '' ? '' : ' · ' + issue.author)),
  issueAi[issue.id] === undefined
    ? null
    : h('span', { className: 'dsh-git-issue-ai is-' + issueAi[issue.id].status }, t('issue.ai.' + issueAi[issue.id].status)))

  const issueKanban = h('div', { className: 'dsh-git-issue-kanban' },
    ([['open', t('issue.openColumn')], ['closed', t('issue.closedColumn')]] as const).map(([status, title]) => {
      const rows = sortedIssues.filter((issue) => issue.status === status)
      return h('div', {
        key: status,
        className: 'dsh-git-issue-column' + (status === 'closed' ? ' is-closed' : ''),
        onDragOver: (event: React.DragEvent) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        },
        onDrop: (event: React.DragEvent) => {
          event.preventDefault()
          const id = event.dataTransfer.getData('text/plain')
          const issue = sortedIssues.find((row) => row.id === id)
          if (issue !== undefined) moveIssueStatus(issue, status)
        },
      },
      h('div', { className: 'dsh-git-issue-column-head' },
        h('span', { className: 'dsh-git-issue-column-title' }, title),
        h('span', { className: 'dsh-git-issue-count' }, String(rows.length))),
      h('div', { className: 'dsh-git-issue-column-body' },
        rows.length === 0
          ? h('div', { className: 'dsh-git-issues-hint' }, status === 'open' ? t('issue.noOpen') : t('issue.noClosed'))
          : rows.map(issueCard)))
    }))

  const issueList = h('div', { className: 'dsh-git-issue-list', 'aria-label': t('issue.listLabel') },
    sortedIssues.length === 0
      ? h('div', { className: 'dsh-git-issues-hint' }, t('issue.empty'))
      : sortedIssues.map((issue) => h('button', {
          key: issue.id,
          type: 'button',
          className: 'dsh-git-issue-row' + (issueBusy === 'status:' + issue.id ? ' is-busy' : ''),
          onClick: () => openIssueDetail(issue),
        },
        h('span', { className: 'dsh-git-issue-dot' + (issue.status === 'closed' ? ' is-closed' : ''), 'aria-hidden': true }),
        h('span', { className: 'dsh-git-issue-name' }, issue.title),
        issueAi[issue.id] === undefined
          ? null
          : h('span', { className: 'dsh-git-issue-ai is-' + issueAi[issue.id].status }, t('issue.ai.' + issueAi[issue.id].status)),
        h('span', { className: 'dsh-git-issue-meta' },
          '#' + issue.short + ' · ' + (issue.status === 'open' ? t('issue.openStatus') : t('issue.closedStatus'))
          + (issue.author === '' ? '' : ' · ' + issue.author)))))

  const detailAi = issueDetail === null ? undefined : issueAi[issueDetail.id]

  const priorityValue = issueDetail === null
    ? ''
    : issueDetail.labels.find((label) => label.startsWith('priority:'))?.slice('priority:'.length) ?? ''
  const detailCycle = issueDetail === null
    ? ''
    : issueDetail.labels.find((label) => label.startsWith('cycle:'))?.slice('cycle:'.length) ?? ''
  const repoName = typeof cwd === 'string' && cwd !== '' ? cwd.split('/').filter(Boolean).pop() ?? '' : ''
  const priorityChoices = ['urgent', 'high', 'medium', 'low'].map((value) => ({
    value,
    label: t('issue.priority.' + value),
  }))
  // Only relative future cycles are offered; names come from the host's clock.
  const cycleChoices = [...new Set([
    ...(detailCycle === '' || detailCycle === issueCurrentCycle || issueCycleNext.includes(detailCycle) ? [] : [detailCycle]),
    ...(issueCurrentCycle === '' ? [] : [issueCurrentCycle]),
    ...issueCycleNext,
  ])]
  const cycleChoiceLabel = (name: string): string => {
    const offset = issueCycleNext.indexOf(name)
    return offset === -1
      ? name
      : `${t(offset === 0 ? 'issue.cycleNext' : 'issue.cycleNextMany', { count: offset + 1 })} · ${name}`
  }

  const propertyRow = (label: string, control: React.ReactNode): React.ReactNode =>
    h('div', { className: 'dsh-git-issue-prop-row' },
      h('span', { className: 'dsh-git-prop-label' }, label),
      h('span', { className: 'dsh-git-prop-value' }, control))

  const issueDetailPane = issueDetail === null
    ? null
    : h('div', { className: 'dsh-git-issue-pane-body' },
      h('div', { className: 'dsh-git-issue-detail' },
        h('div', { className: 'dsh-git-issue-main' },
          h('div', { className: 'dsh-git-issue-crumbs' },
            h('span', { className: 'dsh-git-issue-status-dot is-' + issueDetail.status, 'aria-hidden': true }),
            h('span', null, '#' + issueDetail.short),
            repoName === '' ? null : h('span', { className: 'dsh-git-issue-crumb-sep' }, '·'),
            repoName === '' ? null : h('span', null, repoName)),
          h(AutoTextArea, {
            className: 'dsh-git-issue-title-input',
            value: issueTitleDraft,
            maxLength: 200,
            'aria-label': t('issue.editTitle'),
            disabled: issueBusy !== null,
            onChange: (event: any) => setIssueTitleDraft(event.target.value),
            onBlur: saveIssueTitle,
            onKeyDown: (event: any) => {
              if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
              if (event.key === 'Escape') {
                setIssueTitleDraft(issueDetail.title)
                event.currentTarget.blur()
              }
            },
          }),
          h('div', { className: 'dsh-git-issue-meta' },
            (issueDetail.status === 'open' ? t('issue.openStatus') : t('issue.closedStatus'))
            + (issueDetail.author === '' ? '' : ' · ' + issueDetail.author)
            + (issueDetail.created === '' ? '' : ' · ' + new Date(issueDetail.created).toLocaleDateString())),
          h(AutoTextArea, {
            className: 'dsh-git-issue-textarea dsh-git-issue-body-input',
            value: issueBodyDraft,
            placeholder: t('issue.bodyPlaceholder'),
            'aria-label': t('issue.body'),
            disabled: issueBusy !== null,
            onChange: (event: any) => setIssueBodyDraft(event.target.value),
            onBlur: saveIssueBody,
          }),
          h('div', { className: 'dsh-git-issue-section-title' }, t('issue.properties')),
          h('div', { className: 'dsh-git-issue-props' },
            propertyRow(t('issue.status'), [
              h('span', { key: 'dot', className: 'dsh-git-issue-status-dot is-' + issueDetail.status, 'aria-hidden': true }),
              h('select', {
                key: 'select',
                className: 'dsh-git-prop-select',
                value: issueDetail.status,
                'aria-label': t('issue.status'),
                disabled: issueBusy !== null,
                onChange: (event: any) => setIssueStatus(event.target.value),
              },
              h('option', { value: 'open' }, t('issue.openStatus')),
              h('option', { value: 'closed' }, t('issue.closedStatus'))),
            ]),
            propertyRow(t('issue.priority'), h('select', {
              className: 'dsh-git-prop-select',
              value: priorityValue,
              'aria-label': t('issue.priority'),
              disabled: issueBusy !== null,
              onChange: (event: any) => setIssueLabelValue('priority:', event.target.value === '' ? '' : 'priority:' + event.target.value),
            },
            h('option', { value: '' }, t('issue.priority.none')),
            priorityChoices.map((choice) => h('option', { key: choice.value, value: choice.value }, choice.label)))),
            propertyRow(t('issue.cycle'), h('select', {
              className: 'dsh-git-prop-select',
              value: detailCycle,
              'aria-label': t('issue.cycle'),
              disabled: issueBusy !== null,
              onChange: (event: any) => setIssueLabelValue('cycle:', 'cycle:' + event.target.value),
            },
            cycleChoices.map((cycle) => h('option', { key: cycle, value: cycle }, cycleChoiceLabel(cycle))))),
            h('div', { className: 'dsh-git-issue-prop-block' },
              h('div', { className: 'dsh-git-prop-label' }, t('issue.labels')),
              h('div', { className: 'dsh-git-issue-labels' },
                issueDetail.labels.map((label) => h('span', { key: label, className: 'dsh-git-issue-label-chip' },
                  label,
                  label.startsWith('cycle:')
                    ? null
                    : h('button', {
                        type: 'button',
                        className: 'dsh-git-issue-label-remove',
                        title: t('issue.removeLabel'),
                        'aria-label': t('issue.removeLabel') + ' ' + label,
                        disabled: issueBusy !== null,
                        onClick: () => writeIssueLabel(label, 'remove'),
                      }, '×')))),
              h('div', { className: 'dsh-git-issue-add-label' },
                h('input', {
                  className: 'dsh-git-issue-edit-input',
                  list: 'dsh-git-issue-label-options',
                  value: issueLabelDraft,
                  placeholder: t('issue.labelPlaceholder'),
                  maxLength: 80,
                  onChange: (event: any) => setIssueLabelDraft(event.target.value),
                  onKeyDown: (event: any) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    const label = issueLabelDraft.trim()
                    if (label === '') return
                    writeIssueLabel(label, 'add')
                    setIssueLabelDraft('')
                  },
                }),
                h('datalist', { id: 'dsh-git-issue-label-options' },
                  issueLabelOptions.map((label) => h('option', { key: label, value: label }))),
                h('button', {
                  type: 'button',
                  className: 'dsh-git-issue-secondary',
                  disabled: issueBusy !== null || issueLabelDraft.trim() === '',
                  onClick: () => {
                    const label = issueLabelDraft.trim()
                    if (label === '') return
                    writeIssueLabel(label, 'add')
                    setIssueLabelDraft('')
                  },
                }, t('issue.labelAdd')))),
            propertyRow(t('issue.project'), h('div', { className: 'dsh-git-prop-static' },
              h('span', { className: 'dsh-git-issue-avatar', 'aria-hidden': true }, repoName.slice(0, 1).toUpperCase()),
              h('span', null, repoName === '' ? t('issue.none') : repoName))),
            propertyRow(t('issue.aiLabel'), detailAi === undefined
              ? h('div', { className: 'dsh-git-issue-meta' }, t('issue.aiNone'))
              : h('div', { className: 'dsh-git-issue-meta' }, t('issue.ai.' + detailAi.status) + ' · ' + detailAi.branch)),
            h('div', { className: 'dsh-git-issue-ai-row' },
              h('button', {
                type: 'button',
                className: 'dsh-git-issue-primary',
                disabled: issueBusy !== null,
                onClick: startIssueAi,
              }, issueBusy === 'start'
                ? t('issue.startingAi')
                : detailAi === undefined ? t('issue.startAi') : t('issue.retryAi')),
              detailAi === undefined || detailAi.sessionId === ''
                ? null
                : h('button', {
                    type: 'button',
                    className: 'dsh-git-issue-secondary',
                    onClick: () => onOpenSession?.(detailAi.sessionId),
                  }, t('issue.openSession'))),
            detailAi === undefined || detailAi.reason === ''
              ? null
              : h('div', { className: 'dsh-git-issues-error' }, detailAi.reason)),
          h('div', { className: 'dsh-git-issue-section-title' }, t('issue.activity')),
          h('div', { className: 'dsh-git-issue-comments' },
            issueDetail.comments.length <= 1
              ? h('div', { className: 'dsh-git-issues-hint' }, t('issue.noComments'))
              : issueDetail.comments.slice(1).map((comment, index) => h('div', {
                  key: comment.id === '' ? 'comment-' + index : comment.id,
                  className: 'dsh-git-issue-comment',
                },
                h('div', { className: 'dsh-git-issue-comment-head' },
                  h('span', { className: 'dsh-git-issue-avatar', 'aria-hidden': true },
                    (comment.author === '' ? t('issue.comment') : comment.author).slice(0, 1).toUpperCase()),
                  h('span', { className: 'dsh-git-issue-comment-author' },
                    comment.author === '' ? t('issue.comment') : comment.author)),
                comment.id !== '' && issueEditingComment === comment.id
                  ? h('textarea', {
                      className: 'dsh-git-issue-textarea',
                      value: issueCommentDraft,
                      rows: 3,
                      autoFocus: true,
                      onChange: (event: any) => setIssueCommentDraft(event.target.value),
                      onBlur: saveIssueComment,
                      onKeyDown: (event: any) => {
                        if (event.key === 'Escape') {
                          setIssueEditingComment(null)
                          setIssueCommentDraft('')
                        }
                        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                          event.preventDefault()
                          event.currentTarget.blur()
                        }
                      },
                    })
                  : h('div', {
                      className: 'dsh-git-issue-comment-body',
                      ...(comment.id === '' ? {} : {
                        role: 'button',
                        tabIndex: 0,
                        title: t('issue.editComment'),
                        onClick: () => { setIssueEditingComment(comment.id); setIssueCommentDraft(comment.message) },
                        onKeyDown: (event: any) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return
                          event.preventDefault()
                          setIssueEditingComment(comment.id)
                          setIssueCommentDraft(comment.message)
                        },
                      }),
                    }, comment.message)))),
          h('div', { className: 'dsh-git-issue-compose' },
            h('textarea', {
              className: 'dsh-git-issue-textarea',
              value: issueComment,
              placeholder: t('issue.commentPlaceholder'),
              rows: 3,
              onChange: (event: any) => setIssueComment(event.target.value),
            }),
            h('div', { className: 'dsh-git-issues-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-git-issue-primary',
                disabled: issueBusy !== null || issueComment.trim() === '',
                onClick: addIssueComment,
              }, issueBusy === 'comment' ? t('issue.sending') : t('issue.commentAction')))),
          h('div', { className: 'dsh-git-issue-danger' },
            issueConfirmDelete
              ? h('div', { className: 'dsh-git-issue-danger-row' },
                  h('span', { className: 'dsh-git-issue-meta' }, t('issue.deleteConfirm')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-git-issue-danger-btn',
                    disabled: issueBusy !== null,
                    onClick: deleteIssue,
                  }, issueBusy === 'delete' ? t('issue.deleting') : t('issue.delete')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-git-issue-secondary',
                    onClick: () => setIssueConfirmDelete(false),
                  }, t('issue.cancel')))
              : h('button', {
                  type: 'button',
                  className: 'dsh-git-issue-danger-btn',
                  disabled: issueBusy !== null,
                  onClick: () => setIssueConfirmDelete(true),
                }, t('issue.delete'))))))

  // The composer sits at the bottom like the chat input: create, then it clears.
  const issueComposer = h('div', { className: 'dsh-git-issue-composer' },
    h('textarea', {
      className: 'dsh-git-issue-composer-input',
      value: issueDraft,
      placeholder: t('issue.composerPlaceholder'),
      rows: 2,
      onChange: (event: any) => setIssueDraft(event.target.value),
      onKeyDown: (event: any) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          createIssue()
        }
      },
    }),
    h('div', { className: 'dsh-git-issue-composer-row' },
      h('button', {
        type: 'button',
        className: 'dsh-git-issue-primary dsh-git-issue-composer-create',
        title: t('issue.createHint'),
        disabled: issueBusy !== null || issueDraft.trim() === '',
        onClick: createIssue,
      }, issueBusy === 'new' ? t('issue.creating') : t('issue.create'))))

  const issuesPane = h('div', { className: 'dsh-git-issues' },
    h('div', { className: 'dsh-git-issues-head' },
      h('span', { className: 'dsh-git-issues-title' },
        t('issue.tab'),
        issues === null ? null : h('span', { className: 'dsh-git-issue-count' }, String(openCount))),
      h('button', {
        type: 'button',
        className: 'dsh-git-issue-secondary',
        title: t('issue.switchView'),
        'aria-label': t('issue.switchView'),
        onClick: () => setIssueMode((mode) => mode === 'list' ? 'kanban' : 'list'),
      }, issueMode === 'list' ? t('issue.kanban') : t('issue.list')),
      h('select', {
        className: 'dsh-git-issue-select',
        value: issueCycleFilter,
        title: t('issue.cycleFilter'),
        'aria-label': t('issue.cycleFilter'),
        onChange: (event: any) => setIssueCycleFilter(event.target.value),
      },
      h('option', { value: '' }, t('issue.allCycles')),
      issueCycles.map((cycle) => h('option', { key: cycle, value: cycle }, cycle))),
      issuesUser === '' ? null : h('span', { className: 'dsh-git-issues-user', title: issuesUser }, t('issue.as', { name: issuesUser })),
      h('button', {
        type: 'button',
        className: 'dsh-git-issue-secondary',
        title: t('issue.refresh'),
        'aria-label': t('issue.refresh'),
        disabled: issues === null,
        onClick: () => setIssuesReload((value) => value + 1),
      }, t('issue.refresh'))),
    issuesError === null ? null : h('div', { className: 'dsh-git-issues-error', role: 'alert' }, issuesError),
    h('div', { className: 'dsh-git-issues-work' },
      h('div', { className: 'dsh-git-issues-main' },
        issues === null
          ? h('div', { className: 'dsh-git-issues-hint' }, t('issue.loading'))
          : issueMode === 'kanban' ? issueKanban : issueList),
      issuePanel === null
        ? null
        : h('aside', { className: 'dsh-git-issue-pane', 'aria-label': t('issue.detailLabel') },
            h('div', { className: 'dsh-git-issue-pane-head' },
              h('span', { className: 'dsh-git-issues-title' }, t('issue.detailLabel')),
              h('button', {
                type: 'button',
                className: 'dsh-git-issue-close',
                title: t('issue.cancel'),
                'aria-label': t('issue.cancel'),
                onClick: () => { setIssuePanel(null); setIssuesError(null) },
              }, '×')),
            issueDetailPane)),
    issueComposer)

  const projectLogo = logoOf(projectLogos, repo?.root, repo?.name)
  const projectName = repo?.name ?? ''

  // The editor picker sits at the right end of the workbench tab bar.
  const editorOpener = h('div', { className: 'dsh-git-workbench-editor', ref: editorMenuRef },
    h('button', {
      type: 'button',
      className: 'dsh-git-editor-button',
      title: t('editor.open'),
      'aria-label': t('editor.open'),
      'aria-expanded': editorMenu,
      'aria-haspopup': 'menu',
      onClick: () => { setEditorMenu((open) => !open); setEditorError(null) },
    },
    h(EditorIcon),
    t('editor.button')),
    editorMenu
      ? h('div', { className: 'dsh-git-editor-menu', role: 'menu', 'aria-label': t('editor.menu') },
          editorChoices === null
            ? h('div', { className: 'dsh-git-editor-hint' }, t('editor.starting'))
            : editorChoices.length === 0
              ? h('div', { className: 'dsh-git-editor-hint' }, t('editor.none'))
              : editorChoices.map((editor) => h('button', {
                  key: editor.id,
                  type: 'button',
                  role: 'menuitem',
                  className: 'dsh-git-editor-item',
                  disabled: editor.available !== true || editorBusy !== null,
                  title: editor.available === true ? editor.label : (editor.reason ?? t('editor.unavailable')),
                  onClick: () => openEditor(editor),
                },
                h('span', {
                  className: 'dsh-git-editor-icon',
                  style: { background: editor.color ?? 'var(--dsw-alias-bg-layer-3)' },
                  'aria-hidden': true,
                }, editor.icon ?? editor.label.slice(0, 1)),
                h('span', { className: 'dsh-git-editor-label' }, editor.label),
                editor.available === true
                  ? null
                  : h('span', { className: 'dsh-git-editor-reason' }, t('editor.unavailable')))),
          editorError === null
            ? null
            : h('div', { className: 'dsh-git-editor-error', role: 'alert' }, editorError))
      : null)

  const history = repo === null || repo === undefined
    ? null
    : h('div', { className: 'dsh-git-history', role: 'group', 'aria-label': t('git.history') },
        h('div', { className: 'dsh-git-history-head' },
          h('div', { className: 'dsh-git-history-title' },
            h('span', {
              className: 'dsh-git-history-subject',
              title: activeCommit?.subject ?? t('git.current'),
            }, activeCommit?.subject ?? t('git.current')),
            h('span', { className: 'dsh-git-history-meta' },
              activeCommit === null
                ? t('git.uncommitted')
                : activeCommit.short + ' · ' + activeCommit.author + ' · ' + stamp(activeCommit.date))),
          h('div', { className: 'dsh-git-head-actions', ref: rebaseMenuRef },
            h('span', { className: 'dsh-git-head-branch', title: repo.branch },
              h(BranchIcon, { size: 12 }),
              repo.branch === '' ? 'HEAD' : repo.branch),
            h('span', { className: 'dsh-git-head-sep', 'aria-hidden': true }),
            h('div', { className: 'dsh-git-head-group' },
              h('button', {
                type: 'button',
                className: 'dsh-git-action',
                title: repo.branch === '' ? t('git.push') : t('git.push') + ' ' + repo.branch,
                'aria-label': t('git.push'),
                disabled: busy !== null,
                onClick: () => write('push', {}),
              },
              h('span', { className: 'dsh-git-action-icon', 'aria-hidden': true }, '↑'),
              t('git.push')),
              h('button', {
                type: 'button',
                className: 'dsh-git-action',
                title: t('git.fetch'),
                'aria-label': t('git.fetch'),
                disabled: busy !== null,
                onClick: () => write('fetch', {}),
              },
              h('span', { className: 'dsh-git-action-icon', 'aria-hidden': true }, '↓'),
              t('git.fetch')),
              h('button', {
                type: 'button',
                className: 'dsh-git-action',
                title: t('git.rebase'),
                'aria-label': t('git.rebase'),
                disabled: busy !== null,
                onClick: () => { setRebaseChoices(null); write('rebase', {}) },
              },
              h('span', { className: 'dsh-git-action-icon', 'aria-hidden': true }, '↻'),
              t('git.rebase'))),
            rebaseChoices === null
              ? null
              : h('div', { className: 'dsh-git-rebase-menu', role: 'menu', 'aria-label': t('git.rebasePick') },
                  rebaseChoices.map((ref) => h('button', {
                    key: ref,
                    type: 'button',
                    role: 'menuitem',
                    className: 'dsh-git-rebase-item',
                    onClick: () => { setRebaseChoices(null); write('rebase', { ref }) },
                  }, ref))))),
        h('div', { className: 'dsh-git-history-rail', ref: railRef },
          h('div', { className: 'dsh-git-history-track', style: { width: graphWidth } },
            edgePaths.length === 0 ? null : h('svg', {
              className: 'dsh-git-history-graph' + (relatedEdges === undefined ? '' : ' is-focused'),
              width: graphWidth,
              height: graphHeight,
              'aria-hidden': true,
            }, edgePaths.map((edge, index) => h('path', {
              key: index,
              className: 'is-lane-' + edge.lane + (edge.dashed === true ? ' is-pending' : '') + (edge.related === true ? ' is-related' : ''),
              d: edge.d,
            }))),
            ordered.map((commit) => {
              const dot = dots.get(commit.hash)
              const active = revision === commit.hash
              const refs = commit.refs ?? []
              const lane = laneByHash.get(commit.hash) ?? 0
              const mergeNode = (commit.parents?.length ?? 0) > 1
              const isHead = headHash !== '' && commit.hash === headHash
              return h('button', {
                key: commit.hash,
                type: 'button',
                className: 'dsh-git-card' + (active ? ' is-active' : ''),
                style: { paddingTop: graphHeight + 4 },
                'aria-pressed': active,
                title: commit.subject + ' — ' + commit.author,
                onClick: () => selectRevision(commit.hash),
              },
              dot === undefined ? null : h('span', {
                className: 'dsh-git-card-dot is-lane-' + lane + (mergeNode ? ' is-merge' : '') + (active ? ' is-active' : ''),
                style: { top: dot.y },
                'aria-hidden': true,
              }),
              h('span', { className: 'dsh-git-card-body' },
                h('span', { className: 'dsh-git-card-subject', title: commit.subject }, commit.subject),
                h('span', {
                  className: 'dsh-git-card-meta',
                  title: day(commit.date) + ' - ' + commit.short + ' - ' + commit.author,
                }, day(commit.date) + ' - ' + commit.short + ' - ' + commit.author),
                isHead || refs.length > 0
                  ? h('span', { className: 'dsh-git-card-refs' },
                      isHead ? h('span', { key: 'head', className: 'dsh-git-ref is-head' }, 'HEAD') : null,
                      refs.map((ref) => h('span', {
                        key: ref.kind + ':' + ref.name,
                        className: 'dsh-git-ref is-' + ref.kind,
                        title: ref.kind,
                      }, ref.name)))
                  : null))
            }),
            h('button', {
              type: 'button',
              className: 'dsh-git-card is-worktree' + (current ? ' is-active' : ''),
              style: { paddingTop: graphHeight + 4 },
              'aria-pressed': current,
              title: t('git.current'),
              onClick: () => selectRevision('current'),
            },
            h('span', {
              className: 'dsh-git-card-dot is-worktree' + (current ? ' is-active' : ''),
              style: { top: headDot?.y ?? HISTORY_TOP },
              'aria-hidden': true,
            }),
            h('span', { className: 'dsh-git-card-body' },
              h('span', { className: 'dsh-git-card-subject' }, t('git.current')),
              h('span', { className: 'dsh-git-card-meta' }, t('git.uncommitted')))))),
        h('div', { className: 'dsh-git-history-actions' },
          h('select', {
            className: 'dsh-git-merge-select',
            value: mergeTarget,
            disabled: mergeRefs.length === 0 || busy !== null,
            title: mergeRefs.length === 0 ? t('git.mergeNoRef') : t('git.mergePick'),
            'aria-label': t('git.mergePick'),
            onChange: (event: React.ChangeEvent<HTMLSelectElement>) => setMergeTarget(event.target.value),
          },
          h('option', { value: '' }, t('git.mergePick')),
          mergeRefs.map((name) => h('option', { key: name, value: name }, name))),
          h('button', {
            type: 'button',
            className: 'dsh-git-action is-primary',
            disabled: mergeTarget === '' || busy !== null,
            title: mergeTarget === '' ? t('git.mergeNoRef') : t('git.merge') + ' ' + mergeTarget,
            onClick: () => { if (mergeTarget !== '') write('merge', { ref: mergeTarget }) },
          }, h(MergeIcon), t('git.merge')),
          h('button', {
            type: 'button',
            className: 'dsh-git-action is-ghost',
            disabled: activeCommit === null,
            title: t('git.copyHash'),
            onClick: copyHash,
          }, h(CopyIcon), t('git.copyHash'))))

  const statusBadge = (code: string): React.ReactNode =>
    h('span', {
      className: 'dsh-git-status is-' + code,
      title: statusLabel(code, t),
      'aria-label': statusLabel(code, t),
    }, code === 'A' ? h(PlusIcon, { size: 10 }) : code === 'D' ? h(MinusIcon, { size: 10 }) : code)

  const fileRow = (entry: GitFile, group: FileGroup, depth = 0): React.ReactNode => {
    const parts = pathParts(entry.path)
    const code = groupCode(entry, group)
    const key = rowKey(group, entry.path)
    const checked = activePicked.has(key)
    visibleRows.push({ key, group, path: entry.path })
    const open = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): void => {
      if (!discardEdits()) return
      setSelected(entry.path)
      setMode(entry.status === '?' ? 'file' : 'changes')
      setJumpLine(null)
      const anchor = anchorRef.current
      if (event.shiftKey && anchor !== null) {
        const range = rangeKeys(visibleRows.map((row) => row.key), anchor, key)
        if (range !== null) {
          setPicked(new Set(range))
          return
        }
      }
      if (event.metaKey || event.ctrlKey) {
        setPicked((current) => {
          const next = new Set(current)
          if (next.has(key)) next.delete(key)
          else next.add(key)
          return next
        })
      } else {
        setPicked(new Set([key]))
      }
      anchorRef.current = key
    }
    const reset = group === 'staged'
    const label = reset ? t('git.reset') : t('git.add')
    return h('div', {
      key,
      className: 'dsh-git-file-row'
        + (selected === entry.path ? ' is-selected' : '')
        + (checked ? ' is-picked' : ''),
      style: depth === 0 ? undefined : { paddingLeft: 8 + depth * 12 },
      role: 'button',
      tabIndex: 0,
      title: entry.oldPath === undefined ? entry.path : entry.oldPath + ' → ' + entry.path,
      'aria-pressed': checked,
      onClick: (event: React.MouseEvent) => open(event),
      onKeyDown: (event: React.KeyboardEvent) => {
        // The add/reset button inside the row handles its own keys.
        if (event.target !== event.currentTarget) return
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        open(event)
      },
    },
    statusBadge(code),
    group === 'staged'
      ? h('span', {
          className: 'dsh-git-staged-mark',
          title: t('git.staged'),
          'aria-label': t('git.staged'),
        }, h(CheckIcon, { size: 11 }))
      : null,
    h('span', { className: 'dsh-git-file-path' },
      parts.dir === '' ? null : h('span', { className: 'dsh-git-file-dir' }, parts.dir),
      parts.name),
    h('span', { className: 'dsh-git-counts' }, countText(entry)),
    group === 'single'
      ? null
      : h('button', {
          type: 'button',
          className: 'dsh-git-file-action' + (reset ? ' is-reset' : ' is-add'),
          disabled: busy !== null,
          title: label,
          'aria-label': label + ' ' + entry.path,
          onClick: (event: React.MouseEvent) => {
            event.stopPropagation()
            write(reset ? 'unstage' : 'stage', { path: entry.path })
          },
        }, reset ? h(UndoIcon) : h(PlusIcon)))
  }

  const toggleDir = (key: string): void => setCollapsed((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const countFiles = (node: GitTreeNode): number =>
    node.kind === 'file' ? 1 : node.children.reduce((total, child) => total + countFiles(child), 0)

  /** Flat rows, or nested folders with collapsible children. */
  const renderGroup = (list: GitFile[], group: FileGroup): React.ReactNode => {
    if (viewMode === 'flat') return list.map((entry) => fileRow(entry, group, 0))
    const byPath = new Map(list.map((entry) => [entry.path, entry]))
    const walk = (nodes: GitTreeNode[], depth: number): React.ReactNode[] => {
      const out: React.ReactNode[] = []
      for (const node of nodes) {
        if (node.kind === 'file') {
          const entry = byPath.get(node.path)
          if (entry !== undefined) out.push(fileRow(entry, group, depth))
          continue
        }
        const key = group + ':dir:' + node.path
        const open = !collapsed.has(key)
        const reset = group === 'staged'
        const folderLabel = reset ? t('git.resetFolder') : t('git.addFolder')
        out.push(h('div', {
          key,
          className: 'dsh-git-dir-row',
          style: { paddingLeft: 8 + depth * 12 },
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open,
          onClick: () => toggleDir(key),
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.target !== event.currentTarget) return
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            toggleDir(key)
          },
        },
        h(ChevronIcon, { open }),
        h(FolderIcon),
        h('span', { className: 'dsh-git-dir-name' }, node.name),
        group === 'single'
          ? null
          : h('button', {
              type: 'button',
              className: 'dsh-git-dir-action' + (reset ? ' is-reset' : ' is-add'),
              disabled: busy !== null,
              title: folderLabel + ' ' + node.path,
              'aria-label': folderLabel + ' ' + node.path,
              onClick: (event: React.MouseEvent) => {
                event.stopPropagation()
                write(reset ? 'unstage' : 'stage', { path: node.path })
              },
            }, reset ? h(UndoIcon, { size: 12 }) : h(PlusIcon, { size: 12 })),
        h('span', { className: 'dsh-git-dir-count' }, countFiles(node))))
        if (open) out.push(...walk(node.children, depth + 1))
      }
      return out
    }
    return walk(buildFileTree(list.map((entry) => entry.path)), 0)
  }

  const sectionHead = (
    label: string,
    count: number,
    group: FileGroup,
  ): React.ReactNode =>
    h('div', { className: 'dsh-git-section is-' + group },
      h('span', null, label),
      h('span', { className: 'dsh-git-changes-count' }, count))

  const addAllPaths = [...unstagedFiles, ...untrackedFiles].map((entry) => entry.path)

  const list = files === null
    ? h('div', { className: 'dsh-git-note' }, loading ? t('git.loading') : t('git.noChanges'))
    : files.length === 0
      ? h('div', { className: 'dsh-git-note' }, t('git.noChanges'))
      : current
        ? h(React.Fragment, null,
            stagedFiles.length === 0 ? null : sectionHead(t('git.staged'), stagedFiles.length, 'staged'),
            renderGroup(stagedFiles, 'staged'),
            unstagedFiles.length === 0 ? null : sectionHead(t('git.notStaged'), unstagedFiles.length, 'unstaged'),
            renderGroup(unstagedFiles, 'unstaged'),
            untrackedFiles.length === 0 ? null : sectionHead(t('git.untracked'), untrackedFiles.length, 'untracked'),
            renderGroup(untrackedFiles, 'untracked'))
        : renderGroup(files, 'single')

  const bulk = activePicked.size > 1 && current && (addPicked.length > 0 || resetPicked.length > 0)
    ? h('div', { className: 'dsh-git-bulk', role: 'region', 'aria-label': t('git.selected', { count: activePicked.size }) },
        h('span', { className: 'dsh-git-bulk-count' }, t('git.selected', { count: activePicked.size })),
        addPicked.length === 0 ? null : h('button', {
          type: 'button',
          className: 'dsh-git-bulk-button is-add',
          disabled: busy !== null,
          onClick: () => {
            write('stage', { paths: addPicked })
            clearPicked()
          },
        }, t('git.addSelected', { count: addPicked.length })),
        resetPicked.length === 0 ? null : h('button', {
          type: 'button',
          className: 'dsh-git-bulk-button is-reset',
          disabled: busy !== null,
          onClick: () => {
            write('unstage', { paths: resetPicked })
            clearPicked()
          },
        }, t('git.resetSelected', { count: resetPicked.length })),
        h('button', {
          type: 'button',
          className: 'dsh-git-bulk-clear',
          onClick: clearPicked,
        }, t('git.clearSelection')))
    : null

  // The Space finder: fuzzy paths from the left bar, or a literal grep across
  // the same files. Results never leave the current Git state.
  const paletteRows: Array<{ key: string; path: string; line?: number; text?: string; entry?: GitFile }> = (() => {
    if (palette === null || files === null) return []
    if (palette.mode === 'files') {
      const query = palette.query.trim()
      return files
        .map((entry) => ({ entry, score: query === '' ? 0 : fuzzyScore(entry.path, query) }))
        .filter((row) => row.score !== null)
        .sort((left, right) => (query === '' ? 0 : (right.score ?? 0) - (left.score ?? 0)))
        .map((row) => ({ key: 'file:' + row.entry.path, path: row.entry.path, entry: row.entry }))
    }
    return grep.hits.map((hit, index) => ({
      key: 'hit:' + hit.path + ':' + hit.line + ':' + index, path: hit.path, line: hit.line, text: hit.text,
    }))
  })()
  const paletteIndex = palette === null ? 0 : Math.min(palette.index, Math.max(0, paletteRows.length - 1))
  const paletteNote = palette !== null && palette.mode === 'grep' && grep.error !== null
    ? grep.error
    : palette !== null && palette.mode === 'grep' && grep.loading
      ? t('git.paletteSearching')
      : t('git.paletteEmpty')

  const paletteView = palette === null || files === null ? null : h('div', {
    className: 'dsh-git-palette-backdrop',
    onPointerDown: (event: React.PointerEvent) => { if (event.target === event.currentTarget) setPalette(null) },
  },
  h('div', {
    className: 'dsh-git-palette',
    role: 'dialog',
    'aria-modal': true,
    'aria-label': t('git.palette'),
  },
  h('div', { className: 'dsh-git-palette-modes' },
    h('button', {
      type: 'button',
      className: 'dsh-git-palette-mode' + (palette.mode === 'files' ? ' is-active' : ''),
      'aria-pressed': palette.mode === 'files',
      onClick: () => setPalette({ mode: 'files', query: '', index: 0 }),
    }, t('git.paletteFiles')),
    h('button', {
      type: 'button',
      className: 'dsh-git-palette-mode' + (palette.mode === 'grep' ? ' is-active' : ''),
      'aria-pressed': palette.mode === 'grep',
      onClick: () => setPalette({ mode: 'grep', query: '', index: 0 }),
    }, t('git.paletteGrep'))),
  h('input', {
    className: 'dsh-git-palette-input',
    type: 'text',
    autoFocus: true,
    spellCheck: false,
    value: palette.query,
    placeholder: palette.mode === 'files' ? t('git.paletteFilePlaceholder') : t('git.paletteGrepPlaceholder'),
    'aria-label': palette.mode === 'files' ? t('git.paletteFilePlaceholder') : t('git.paletteGrepPlaceholder'),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPalette({ ...palette, query: event.target.value, index: 0 }),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPalette(null)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        setPalette({ mode: palette.mode === 'files' ? 'grep' : 'files', query: '', index: 0 })
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (paletteRows.length === 0) return
        const step = event.key === 'ArrowDown' ? 1 : -1
        setPalette({ ...palette, index: Math.max(0, Math.min(paletteRows.length - 1, paletteIndex + step)) })
        return
      }
      if (event.key === 'Enter') {
        const row = paletteRows[paletteIndex]
        if (row === undefined) return
        event.preventDefault()
        setPalette(null)
        openChoice(row.path, row.line)
      }
    },
  }),
  h('div', { className: 'dsh-git-palette-list', role: 'listbox', 'aria-label': t('git.palette') },
    paletteRows.length === 0
      ? palette.mode === 'grep' && palette.query.trim() === ''
        ? null
        : h('div', { className: 'dsh-git-palette-note' }, paletteNote)
      : paletteRows.slice(0, 200).map((row, index) => {
        const active = index === paletteIndex
        const parts = pathParts(row.path)
        return h('button', {
          key: row.key,
          ref: active ? paletteActiveRef : undefined,
          type: 'button',
          role: 'option',
          'aria-selected': active,
          className: 'dsh-git-palette-row' + (active ? ' is-active' : ''),
          onMouseEnter: () => { if (!active) setPalette({ ...palette, index }) },
          onClick: () => { setPalette(null); openChoice(row.path, row.line) },
        },
        row.entry !== undefined
          ? h(React.Fragment, null,
              h('span', { className: 'dsh-git-palette-badge' }, statusBadge(row.entry.status)),
              h('span', { className: 'dsh-git-palette-path' },
                parts.dir === '' ? null : h('span', { className: 'dsh-git-palette-dir' }, parts.dir),
                parts.name),
              h('span', { className: 'dsh-git-palette-counts' }, countText(row.entry)))
          : h(React.Fragment, null,
              h('span', { className: 'dsh-git-palette-path' },
                parts.dir === '' ? null : h('span', { className: 'dsh-git-palette-dir' }, parts.dir),
                parts.name),
              h('span', { className: 'dsh-git-palette-line' }, String(row.line ?? '')),
              h('span', { className: 'dsh-git-palette-text' }, (row.text ?? '').trimStart())))
      })),
  h('div', { className: 'dsh-git-palette-foot' },
    t('git.paletteHint'),
    grep.truncated && palette.mode === 'grep' ? h('span', null, t('git.paletteTruncated')) : null)))

  // One bar under the viewer; only its buttons change between view and edit.
  const canEditFile = mode === 'file' && revision === 'current' && file !== null
    && file.content !== undefined && file.binary !== true && file.tooLarge !== true
  const wrapButton = h('button', {
    type: 'button',
    className: 'dsh-git-edit-button' + (wrap ? ' is-on' : ''),
    'aria-pressed': wrap,
    title: wrap ? t('git.nowrap') : t('git.wrap'),
    onClick: () => setWrap((value) => !value),
  }, wrap ? t('git.nowrap') : t('git.wrap'))

  const fileBar = mode === 'file' && file !== null && file.content !== undefined && file.error === undefined
    ? h('div', { className: 'dsh-git-content-bar' },
        wrapButton,
        canEditFile
          ? editing
            ? h(React.Fragment, null,
                h('button', {
                  type: 'button',
                  className: 'dsh-git-edit-button',
                  disabled: editHistory.past.length === 0,
                  title: t('git.undo'),
                  onClick: undoEdit,
                }, t('git.undo')),
                h('button', {
                  type: 'button',
                  className: 'dsh-git-edit-button',
                  disabled: editHistory.future.length === 0,
                  title: t('git.redo'),
                  onClick: redoEdit,
                }, t('git.redo')),
                h('span', { className: 'dsh-git-bar-spacer' }),
                h('button', {
                  type: 'button',
                  className: 'dsh-git-edit-button',
                  disabled: busy !== null,
                  title: t('git.cancel'),
                  onClick: cancelEdit,
                }, t('git.cancel')),
                h('button', {
                  type: 'button',
                  className: 'dsh-git-edit-button is-primary',
                  disabled: busy !== null,
                  title: t('git.save'),
                  onClick: saveEdit,
                }, t('git.save')))
            : h(React.Fragment, null,
                h('span', { className: 'dsh-git-bar-spacer' }),
                h('button', {
                  type: 'button',
                  className: 'dsh-git-edit-button',
                  title: t('git.edit'),
                  onClick: startEdit,
                }, t('git.edit')))
          : null)
    : null

  // The Code and Issues tabs are the Git workbench and can never close; editors stack beside them.
  const workbenchTabs = h('div', { className: 'dsh-git-workbench-bar' },
    h('div', { className: 'dsh-git-workbench-tabs', role: 'tablist', 'aria-label': t('editor.tabs') },
    projectLogo === undefined
      ? null
      : h('span', { className: 'dsh-git-project-logo', title: projectName },
          h('img', { src: projectLogo, alt: projectName, width: 24, height: 24 })),
    h('div', { role: 'presentation', className: 'dsh-git-workbench-tab' + (activeTab === 'code' ? ' is-active' : '') },
      h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': activeTab === 'code',
        className: 'dsh-git-tab-button',
        onClick: () => { setEditorKeys(false); setActiveTab('code') },
      }, t('git.codeTab'))),
    h('div', { role: 'presentation', className: 'dsh-git-workbench-tab' + (activeTab === 'issues' ? ' is-active' : '') },
      h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': activeTab === 'issues',
        className: 'dsh-git-tab-button',
        onClick: () => { setEditorKeys(false); setActiveTab('issues') },
      }, t('issue.tab'))),
    (repoCwd === undefined ? [] : editorTabs.filter((tab) => tab.session === (sessionId ?? ''))).map((tab) => h('div', {
      key: editorTabKey(tab.session, tab.id),
      role: 'presentation',
      className: 'dsh-git-workbench-tab' + (activeTab === editorTabKey(tab.session, tab.id) ? ' is-active' : ''),
    },
    h('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': activeTab === editorTabKey(tab.session, tab.id),
      className: 'dsh-git-tab-button',
      onClick: () => { setEditorKeys(false); setActiveTab(editorTabKey(tab.session, tab.id)) },
    },
    h('span', {
      className: 'dsh-git-tab-icon',
      style: { background: tab.color ?? 'var(--dsw-alias-bg-layer-3)' },
      'aria-hidden': true,
    }, tab.icon ?? tab.label.slice(0, 1)),
    tab.label),
    h('button', {
      type: 'button',
      className: 'dsh-git-tab-close',
      title: t('editor.closeTab', { label: tab.label }),
      'aria-label': t('editor.closeTab', { label: tab.label }),
      onClick: () => closeEditorTab(editorTabKey(tab.session, tab.id)),
    }, '×')))),
    editorOpener)

  // Every open editor stays mounted: a hidden iframe keeps its ttyd session alive.
  const editorPanes = editorTabs.map((tab) => h('div', {
    key: 'pane:' + editorTabKey(tab.session, tab.id),
    className: 'dsh-git-editor-pane',
    style: { display: activeTab === editorTabKey(tab.session, tab.id) ? 'flex' : 'none' },
  },
  h('iframe', {
    src: tab.url,
    title: tab.label,
    allow: 'clipboard-read; clipboard-write; fullscreen',
    className: 'dsh-git-editor-frame',
    onFocus: () => setEditorKeys(true),
    onBlur: () => setEditorKeys(false),
  })))

  return h('div', {
    className: 'dsh-git-split' + (repo === null ? ' is-plain' : ''),
    'data-dsh-git-split': '',
    ref: paneRef,
    onPointerEnter: () => { paneHover.current = true },
    onPointerLeave: () => { paneHover.current = false },
  },
    h('style', null, GIT_CSS),
    repo === null
      ? null
      : h('section', { className: 'dsh-git-code', 'aria-label': t('git.title'), style: { flexBasis: splitWidth + '%' } },
          repo === undefined ? null : workbenchTabs,
          repo === undefined ? null : h('div', { className: 'dsh-git-code-body', style: { display: activeTab === 'code' ? 'flex' : 'none' } },
          history,
          notice === null
            ? null
            : h('div', { className: 'dsh-git-notice is-' + notice.kind, role: 'status' },
                h('span', { className: 'dsh-git-notice-text' }, notice.text),
                notice.action === undefined
                  ? null
                  : h('button', {
                      type: 'button',
                      className: 'dsh-git-notice-action',
                      title: notice.action.title,
                      disabled: busy !== null,
                      onClick: notice.action.run,
                    }, notice.action.label)),
          h('div', { className: 'dsh-git-body' },
            h('aside', {
              className: 'dsh-git-changes',
              'aria-busy': busy !== null,
              style: { width: changesWidth },
            },
              h('div', { className: 'dsh-git-changes-head' },
                t('git.changes'),
                files === null ? null : h('span', { className: 'dsh-git-changes-count' }, files.length),
                h('div', { className: 'dsh-git-view-toggle', role: 'group', 'aria-label': t('git.viewToggle') },
                  h('button', {
                    type: 'button',
                    className: 'dsh-git-view-button' + (viewMode === 'flat' ? ' is-active' : ''),
                    'aria-pressed': viewMode === 'flat',
                    'aria-label': t('git.flatView'),
                    title: t('git.flatView'),
                    onClick: () => setViewMode('flat'),
                  }, h(FlatIcon)),
                  h('button', {
                    type: 'button',
                    className: 'dsh-git-view-button' + (viewMode === 'tree' ? ' is-active' : ''),
                    'aria-pressed': viewMode === 'tree',
                    'aria-label': t('git.treeView'),
                    title: t('git.treeView'),
                    onClick: () => setViewMode('tree'),
                  }, h(TreeViewIcon)))),
              h('div', { className: 'dsh-git-file-list' }, list),
              bulk,
              current
                ? h('div', { className: 'dsh-git-commit-box' },
                    h('div', { className: 'dsh-git-quick' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-git-quick-button is-add',
                        disabled: busy !== null || addAllPaths.length === 0,
                        onClick: () => {
                          write('stage', { paths: addAllPaths })
                          clearPicked()
                        },
                      }, t('git.addAll')),
                      h('button', {
                        type: 'button',
                        className: 'dsh-git-quick-button',
                        disabled: busy !== null || stagedFiles.length === 0,
                        onClick: () => {
                          write('unstage', { paths: stagedFiles.map((entry) => entry.path) })
                          clearPicked()
                        },
                      }, t('git.resetAll'))),
                    h('div', { className: 'dsh-git-commit-row' },
                      h('input', {
                        className: 'dsh-git-commit-input',
                        type: 'text',
                        value: message,
                        placeholder: t('git.commitMessage'),
                        'aria-label': t('git.commitMessage'),
                        spellCheck: false,
                        onChange: (event: React.ChangeEvent<HTMLInputElement>) => setMessage(event.target.value),
                        onKeyDown: (event: React.KeyboardEvent) => {
                          if (event.key === 'Enter') commit()
                        },
                      }),
                      h('button', {
                        type: 'button',
                        className: 'dsh-git-primary-button',
                        disabled: busy !== null,
                        onClick: commit,
                      }, t('git.commit'))))
                : null),
            h('div', {
              className: 'dsh-git-resize',
              role: 'separator',
              'aria-orientation': 'vertical',
              'aria-label': t('git.resize'),
              'aria-valuenow': changesWidth,
              'aria-valuemin': CHANGES_MIN,
              'aria-valuemax': CHANGES_MAX,
              tabIndex: 0,
              onPointerDown: (event: React.PointerEvent) => {
                event.preventDefault()
                event.currentTarget.setPointerCapture(event.pointerId)
                drag.current = { x: event.clientX, width: changesWidth }
              },
              onPointerMove: (event: React.PointerEvent) => {
                const start = drag.current
                if (start === null) return
                setChangesWidth(Math.min(CHANGES_MAX, Math.max(CHANGES_MIN, start.width + event.clientX - start.x)))
              },
              onPointerUp: (event: React.PointerEvent) => {
                drag.current = null
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId)
                }
              },
              onKeyDown: (event: React.KeyboardEvent) => {
                const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
                if (step === 0) return
                event.preventDefault()
                setChangesWidth((value) => Math.min(CHANGES_MAX, Math.max(CHANGES_MIN, value + step)))
              },
            }),
            h('section', { className: 'dsh-git-content' },
              h('div', { className: 'dsh-git-content-head' },
                change === null
                  ? null
                  : h('span', {
                      className: 'dsh-git-status dsh-git-content-status is-' + change.status,
                      title: statusLabel(change.status, t),
                    }, statusLabel(change.status, t)),
                h('span', { className: 'dsh-git-content-path', title: selected ?? '' }, selected ?? t('git.pickFile')),
                selected === null
                  ? null
                  : h('div', { className: 'dsh-git-mode' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-git-mode-button' + (mode === 'changes' ? ' is-active' : ''),
                        'aria-pressed': mode === 'changes',
                        onClick: () => { if (discardEdits()) setMode('changes') },
                      }, t('git.changesTab')),
                      h('button', {
                        type: 'button',
                        className: 'dsh-git-mode-button' + (mode === 'file' ? ' is-active' : ''),
                        'aria-pressed': mode === 'file',
                        onClick: () => setMode('file'),
                      }, t('git.fileTab')))),
              selected === null
                ? h('div', { className: 'dsh-git-note' }, t('git.pickFile'))
                : h('div', { className: 'dsh-git-diff' },
                    mode === 'file' ? renderFile() : renderDiff()),
              fileBar))),
          repo === undefined
            ? null
            : h('div', {
                className: 'dsh-git-issues-body',
                style: { display: activeTab === 'issues' ? 'flex' : 'none' },
              }, issuesPane),
          // Kept outside the loading branch: an unmounted iframe drops its
          // WebSocket, and ttyd kills nvim when the last client leaves.
          editorPanes),
    repo === null || repo === undefined
      ? null
      : h('div', {
          className: 'dsh-git-split-resize',
          role: 'separator',
          'aria-orientation': 'vertical',
          'aria-label': t('git.splitResize'),
          'aria-valuenow': Math.round(splitWidth),
          'aria-valuemin': SPLIT_MIN,
          'aria-valuemax': SPLIT_MAX,
          tabIndex: 0,
          onPointerDown: (event: React.PointerEvent) => {
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 0
            splitDrag.current = { x: event.clientX, percent: splitWidth, width }
          },
          onPointerMove: (event: React.PointerEvent) => {
            const start = splitDrag.current
            if (start === null || start.width === 0) return
            // 420px is the code pane's CSS min-width; 320px is the chat's floor.
            const min = Math.max(SPLIT_MIN, (420 / start.width) * 100)
            const max = Math.min(SPLIT_MAX, 100 - (320 / start.width) * 100)
            if (min > max) return
            const next = start.percent + ((event.clientX - start.x) / start.width) * 100
            setSplitWidth(Math.min(max, Math.max(min, next)))
          },
          onPointerUp: (event: React.PointerEvent) => {
            splitDrag.current = null
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId)
            }
          },
          onKeyDown: (event: React.KeyboardEvent) => {
            const step = event.key === 'ArrowLeft' ? -2 : event.key === 'ArrowRight' ? 2 : 0
            if (step === 0) return
            event.preventDefault()
            setSplitWidth((value) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value + step)))
          },
        }),
    h('section', { className: 'dsh-git-chat' },
      // The split owns the shell, so it draws the shipped View tab row itself.
      h('div', { className: 'dsh-git-chat-head' },
        viewTabs.length < 2
          ? null
          : h('div', { className: 'dsh-git-view-tabs', role: 'tablist', 'aria-label': t('git.views') },
              viewTabs.map((tab) => h('button', {
                key: tab.id,
                type: 'button',
                role: 'tab',
                'aria-selected': activeView === tab.id,
                className: 'dsh-git-view-tab' + (activeView === tab.id ? ' is-active' : ''),
                onClick: () => setChatView(tab.id),
              }, typeof tab.label === 'function' ? tab.label() : tab.label))),
        onToggleSidebar === undefined
          ? null
          : h('button', {
              type: 'button',
              className: 'dsh-git-chat-sidebar',
              title: t('header.rightbar'),
              'aria-label': t('header.rightbar'),
              'aria-expanded': sidebarOpen,
              // The host toggles outside React, so pump the poll to redraw the chevrons.
              onClick: () => {
                onToggleSidebar()
                setVersion((value) => value + 1)
              },
            },
            h('svg', {
              viewBox: '0 0 16 16',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.7,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              // Open: mirror right, the way the next click sends the column.
              style: sidebarOpen ? { transform: 'scaleX(-1)' } : undefined,
              'aria-hidden': true,
            },
            h('path', { d: 'M7.5 3.5 3.5 8l4 4.5' }),
            h('path', { d: 'M12.5 3.5 8.5 8l4 4.5' })))),
      chat),
    paletteView)
}
