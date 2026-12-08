/**
 * Repo-relative path safety and Git status/name-status/numstat parsing for
 * the split Git pane. Pure functions so the Host route and its tests share them.
 */
import { resolve, sep } from 'node:path'

/** Status letter shown on a change row: M, A, D, R, C, U, T, or ?. */
export type GitCode = 'M' | 'A' | 'D' | 'R' | 'C' | 'U' | 'T' | '?'

/** One parsed porcelain record, keyed by repo-relative path. */
export type GitStatusMap = Map<string, GitCode>

/** One porcelain record, keeping the index and worktree columns apart. */
export interface GitStatusEntry {
  path: string
  oldPath?: string
  /** Index (staged) column, ' ' when unchanged. */
  index: string
  /** Worktree column, ' ' when unchanged. */
  worktree: string
  code: GitCode
}

/**
 * Parse `git status --porcelain -z` output into rows that keep both columns.
 *
 * -z reverses rename records to `XY new\0old\0`. Ignored (!) and unmodified
 * entries produce no row.
 * @param output - NUL-separated porcelain records.
 * @returns one row per changed path.
 */
export function parseStatusEntries(output: string): GitStatusEntry[] {
  const rows: GitStatusEntry[] = []
  const parts = output.split('\0')
  for (let index = 0; index < parts.length; index += 1) {
    const record = parts[index]
    if (record === undefined || record.length < 4) continue
    const xy = record.slice(0, 2)
    const path = record.slice(3)
    if (path === '') continue
    const code = statusCode(xy)
    if (code === undefined) continue
    const entry: GitStatusEntry = { path, index: xy[0] ?? ' ', worktree: xy[1] ?? ' ', code }
    if (xy.includes('R') || xy.includes('C')) {
      const oldPath = parts[index + 1]
      if (oldPath !== undefined && oldPath !== '') entry.oldPath = oldPath
      index += 1
    }
    rows.push(entry)
  }
  return rows
}

/**
 * Parse `git status --porcelain -z` output into path to status letter.
 *
 * @param output - NUL-separated porcelain records.
 * @returns repo-relative path to status letter.
 */
export function parseStatusZ(output: string): GitStatusMap {
  const map: GitStatusMap = new Map()
  for (const entry of parseStatusEntries(output)) map.set(entry.path, entry.code)
  return map
}

/**
 * Pick the visible letter from a two-column porcelain code.
 * @param xy - two-character index/worktree code.
 * @returns the letter, or undefined for ignored and clean records.
 */
export function statusCode(xy: string): GitCode | undefined {
  if (xy === '??') return '?'
  const index = xy[0] ?? ' '
  const worktree = xy[1] ?? ' '
  const letter = index !== ' ' && index !== '?' ? index : worktree
  switch (letter) {
    case 'M': case 'A': case 'D': case 'R': case 'C': case 'U': case 'T':
      return letter
    default:
      return undefined
  }
}

/**
 * Resolve a repo-relative path under the root, refusing escapes.
 * @param root - absolute repository root.
 * @param relative - user-supplied repo-relative path; '' means the root.
 * @returns the absolute path, or undefined for an absolute, parent, or NUL path.
 */
export function safeJoin(root: string, relative: string): string | undefined {
  if (relative.includes('\0')) return undefined
  if (relative.startsWith('/') || /^[a-zA-Z]:[\\/]/u.test(relative)) return undefined
  const parts = relative.split(/[\\/]/u)
  if (parts.some((part) => part === '..')) return undefined
  const target = resolve(root, relative === '' ? '.' : relative)
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  if (target !== root && !target.startsWith(prefix)) return undefined
  return target
}

/**
 * Whether an absolute path stays inside a real (symlink-resolved) root.
 * @param realRoot - resolved repository root.
 * @param candidate - resolved candidate path.
 * @returns true when the candidate is the root or below it.
 */
export function withinRoot(realRoot: string, candidate: string): boolean {
  if (candidate === realRoot) return true
  const prefix = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`
  return candidate.startsWith(prefix)
}

/** What a ref points at, as the timeline colours it. */
export type GitRefKind = 'branch' | 'remote' | 'tag'

/** One ref name and where it lives: a local branch, a remote branch, or a tag. */
export interface GitRefName {
  name: string
  kind: GitRefKind
}

/**
 * Group branch, remote-branch, and tag names by commit.
 *
 * Reads `for-each-ref --format='%(objectname) %(refname) %(symref)'`.
 * A symbolic ref (a remote HEAD) repeats a branch already listed, so it is
 * skipped.
 * @param output - one ref per line.
 * @returns commit hash to its refs, in Git's order.
 */
export function parseRefs(output: string): Map<string, GitRefName[]> {
  const map = new Map<string, GitRefName[]>()
  for (const line of output.split('\n')) {
    if (line === '') continue
    const [hash = '', refname = '', symref = ''] = line.split(' ')
    if (hash === '' || refname === '' || symref !== '') continue
    const ref = refOf(refname)
    if (ref === undefined) continue
    const list = map.get(hash) ?? []
    list.push(ref)
    map.set(hash, list)
  }
  return map
}

/** Classify a full ref name and strip its namespace. */
function refOf(refname: string): GitRefName | undefined {
  if (refname.startsWith('refs/heads/')) return { name: refname.slice(11), kind: 'branch' }
  if (refname.startsWith('refs/remotes/')) return { name: refname.slice(13), kind: 'remote' }
  if (refname.startsWith('refs/tags/')) return { name: refname.slice(10), kind: 'tag' }
  return undefined
}

/** One changed file in a commit or the working tree. */
export interface GitChange {
  path: string
  oldPath?: string
  status: string
  additions?: number | null
  deletions?: number | null
}

/**
 * Parse `git diff-tree --name-status -z` output.
 * Rename and copy records carry the source path before the target.
 * @param output - NUL-separated name-status records.
 * @returns one row per changed file, keyed by its current path.
 */
export function parseNameStatusZ(output: string): GitChange[] {
  const rows: GitChange[] = []
  const parts = output.split('\0')
  for (let index = 0; index < parts.length; index += 1) {
    const code = parts[index]
    if (code === undefined || code === '') continue
    const letter = code[0] ?? ''
    if (letter === 'R' || letter === 'C') {
      const oldPath = parts[index += 1] ?? ''
      const path = parts[index += 1] ?? ''
      if (path !== '') rows.push({ path, oldPath, status: letter })
    } else {
      const path = parts[index += 1] ?? ''
      if (path !== '') rows.push({ path, status: letter })
    }
  }
  return rows
}

/**
 * Parse `git diff --numstat -z` output.
 * A rename record leaves its path field empty and appends source then target.
 * @param output - NUL-separated numstat records.
 * @returns additions/deletions keyed by the current path; null means binary.
 */
export function parseNumstatZ(output: string): Map<string, { additions: number | null; deletions: number | null }> {
  const map = new Map<string, { additions: number | null; deletions: number | null }>()
  const parts = output.split('\0')
  for (let index = 0; index < parts.length; index += 1) {
    const record = parts[index]
    if (record === undefined || record === '') continue
    const fields = record.split('\t')
    if (fields.length < 3) continue
    const additions = fields[0] === '-' ? null : Number(fields[0])
    const deletions = fields[1] === '-' ? null : Number(fields[1])
    let path = fields.slice(2).join('\t')
    if (path === '') {
      index += 1
      path = parts[index += 1] ?? ''
    }
    if (path !== '') map.set(path, { additions, deletions })
  }
  return map
}
