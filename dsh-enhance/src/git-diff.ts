/** Unified-diff rows for the split pane's line-numbered viewer. */

/** One rendered row; line numbers are null where the side has no line. */
export interface DiffRow {
  kind: 'meta' | 'hunk' | 'add' | 'del' | 'context'
  oldNo: number | null
  newNo: number | null
  text: string
}

const META_PREFIXES = [
  'diff --git ', 'index ', '--- ', '+++ ', 'new file mode ', 'deleted file mode ',
  'old mode ', 'new mode ', 'similarity index ', 'dissimilarity index ',
  'rename from ', 'rename to ', 'copy from ', 'copy to ',
]

/** Parse one hunk header and return its two starting line numbers. */
function hunkStart(line: string): { oldNo: number; newNo: number } | undefined {
  const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(line)
  if (match === null) return undefined
  return { oldNo: Number(match[1]), newNo: Number(match[2]) }
}

/** One side of a diff, flattened into the lines Shiki tokenizes. */
export interface DiffSide {
  lines: string[]
  /** Row index in the full diff to its index in `lines`. */
  rowLine: Map<number, number>
}

/**
 * Split rows into the old and new sides for syntax highlighting.
 *
 * A context row belongs to both sides. Only rows with text take part; meta and
 * hunk rows keep their own styling.
 * @param rows - parsed diff rows.
 * @returns both sides, each with its line list and row mapping.
 */
export function diffSides(rows: DiffRow[]): { old: DiffSide; next: DiffSide } {
  const old: DiffSide = { lines: [], rowLine: new Map() }
  const next: DiffSide = { lines: [], rowLine: new Map() }
  rows.forEach((row, index) => {
    if (row.kind === 'meta' || row.kind === 'hunk') return
    if (row.kind !== 'add') {
      old.rowLine.set(index, old.lines.length)
      old.lines.push(row.text)
    }
    if (row.kind !== 'del') {
      next.rowLine.set(index, next.lines.length)
      next.lines.push(row.text)
    }
  })
  return { old, next }
}

/**
 * Turn `git diff` text into numbered rows.
 * @param text - unified diff output, one file.
 * @returns rows in display order with old/new line numbers.
 */
export function parseUnifiedDiff(text: string): DiffRow[] {
  const rows: DiffRow[] = []
  let oldNo = 0
  let newNo = 0
  for (const line of text.split('\n')) {
    if (line === '') continue
    if (META_PREFIXES.some((prefix) => line.startsWith(prefix))) {
      rows.push({ kind: 'meta', oldNo: null, newNo: null, text: line })
      continue
    }
    if (line.startsWith('@@')) {
      const start = hunkStart(line)
      if (start !== undefined) {
        oldNo = start.oldNo
        newNo = start.newNo
      }
      rows.push({ kind: 'hunk', oldNo: null, newNo: null, text: line })
      continue
    }
    if (line.startsWith('\\')) {
      rows.push({ kind: 'meta', oldNo: null, newNo: null, text: line })
      continue
    }
    if (line.startsWith('+')) {
      rows.push({ kind: 'add', oldNo: null, newNo, text: line.slice(1) })
      newNo += 1
      continue
    }
    if (line.startsWith('-')) {
      rows.push({ kind: 'del', oldNo, newNo: null, text: line.slice(1) })
      oldNo += 1
      continue
    }
    if (line.startsWith(' ')) {
      rows.push({ kind: 'context', oldNo, newNo, text: line.slice(1) })
      oldNo += 1
      newNo += 1
      continue
    }
    // Trailing non-diff text (e.g. a note after the patch) stays visible.
    rows.push({ kind: 'meta', oldNo: null, newNo: null, text: line })
  }
  return rows
}

/**
 * Flag draft lines that have no matching line left in the original.
 * Occurrence-counted, so a reordered line is not marked; only insertions are.
 * @param original - file text before editing.
 * @param draft - file text being edited.
 * @returns one flag per draft line, in order.
 */
export function addedLines(original: string, draft: string): boolean[] {
  const remaining = new Map<string, number>()
  for (const line of original.split('\n')) remaining.set(line, (remaining.get(line) ?? 0) + 1)
  return draft.split('\n').map((line) => {
    const count = remaining.get(line) ?? 0
    if (count === 0) return true
    remaining.set(line, count - 1)
    return false
  })
}
