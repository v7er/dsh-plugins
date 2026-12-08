/**
 * Review projection for the right-sidebar Review tab.
 *
 * Every file the turn wrote or edited becomes one item with its captured text
 * (write content, edit replacement, or patch body). Every image block in the
 * turn — user attachments, tool results such as `read_image`, and assistant
 * output — becomes a review image. The tab only renders this projection.
 */
import {
  stepOfNode, turnOfNode, type FlowEventNode, type FlowSnapshot, type FlowStatus,
} from './flow-graph.ts'

export type ReviewChange = 'write' | 'edit' | 'patch'

/** Durable image reference, narrowed to what the shared gallery loader needs. */
export interface ReviewImageAttachment {
  attachmentId: string
  mediaType: string
  bytes: number
  width: number
  height: number
  name?: string
}

export interface ReviewFile {
  kind: 'file'
  id: string
  turn: number
  step: number
  path: string
  name: string
  dir: string
  change: ReviewChange
  body: string
  tool: string
  status: FlowStatus
  /** Writes and edits to the same path in one turn collapse into one item. */
  count: number
  truncated: boolean
}

export interface ReviewImage {
  kind: 'image'
  id: string
  turn: number
  step: number
  name: string
  attachment: ReviewImageAttachment
  tool?: string
  status: FlowStatus
}

export type ReviewItem = ReviewFile | ReviewImage

export interface ReviewTurn {
  turn: number
  files: ReviewFile[]
  images: ReviewImage[]
}

export interface FlowReview {
  turns: ReviewTurn[]
  fileCount: number
  imageCount: number
}

export const MAX_REVIEW_BODY = 120_000

// shortcut: whole-file preview caps at 120k chars; open the path in an editor for larger files.
const FILE_TOOL_RE = /^(?:write|write_file|edit|edit_file|apply_patch|str_replace_editor|create_file|patch_file)$/u
const PATCH_PATH_RE = /\*\*\* (?:Add|Update|Delete) File: (.+)/gu
const OLD_KEYS = ['old_string', 'old_str', 'oldText', 'old_text', 'old'] as const
const NEW_KEYS = ['new_string', 'new_str', 'newText', 'new_text', 'new'] as const

function rawRecord(raw: unknown): Record<string, unknown> | undefined {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : undefined
  } catch {
    return undefined
  }
}

/** Read one argument from a plain object, raw JSON text, or a PartialArguments view. */
function readArg(raw: unknown, args: unknown, key: string): unknown {
  const record = rawRecord(raw)
  if (record !== undefined && Object.hasOwn(record, key)) return record[key]
  if (args !== null && typeof args === 'object' && !Array.isArray(args)) {
    const view = args as Record<string, unknown> & {
      value?: (name: string) => unknown
      text?: (name: string) => unknown
    }
    if (typeof view.text === 'function') {
      const text = view.text(key)
      if (typeof text === 'string') return text
    }
    if (typeof view.value === 'function') {
      const value = view.value(key)
      if (value !== undefined) return value
    }
    if (Object.hasOwn(view, key)) return view[key]
  }
  return undefined
}

function readStringArg(raw: unknown, args: unknown, keys: readonly string[]): { found: boolean; value: string } {
  for (const key of keys) {
    const value = readArg(raw, args, key)
    if (typeof value === 'string') return { found: true, value }
  }
  return { found: false, value: '' }
}

function readText(raw: unknown, args: unknown, keys: readonly string[]): string {
  return readStringArg(raw, args, keys).value
}

function fieldOf(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value !== '') return value
  }
  return ''
}

function pathOf(raw: unknown, args: unknown): string {
  return readText(raw, args, ['file_path', 'path', 'filePath', 'target', 'notebook_path'])
}

function patchPaths(raw: unknown, args: unknown): string[] {
  const patch = readText(raw, args, ['input', 'patch'])
  const paths: string[] = []
  for (const match of patch.matchAll(PATCH_PATH_RE)) {
    const path = match[1]?.trim() ?? ''
    if (path !== '' && !paths.includes(path)) paths.push(path)
  }
  return paths
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/u).filter((part) => part !== '')
  return parts.at(-1) ?? path
}

function dirName(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return cut <= 0 ? '' : path.slice(0, cut)
}

function editPairs(raw: unknown, args: unknown): { old: string; next: string }[] {
  const pairs: { old: string; next: string }[] = []
  const edits = readArg(raw, args, 'edits')
  if (Array.isArray(edits)) {
    for (const entry of edits) {
      if (entry === null || typeof entry !== 'object') continue
      const record = entry as Record<string, unknown>
      const old = fieldOf(record, OLD_KEYS)
      const next = fieldOf(record, NEW_KEYS)
      if (old !== '' || next !== '') pairs.push({ old, next })
    }
  }
  const old = readText(raw, args, OLD_KEYS)
  const next = readText(raw, args, NEW_KEYS)
  if (old !== '' || next !== '') pairs.push({ old, next })
  return pairs
}

function renderPairs(pairs: readonly { old: string; next: string }[]): string {
  return pairs.map((pair) => {
    const removed = pair.old === '' ? '' : pair.old.split('\n').map((line) => `- ${line}`).join('\n')
    const added = pair.next === '' ? '' : pair.next.split('\n').map((line) => `+ ${line}`).join('\n')
    return [removed, added].filter((part) => part !== '').join('\n')
  }).filter((part) => part !== '').join('\n\n')
}

function fileBody(tool: string, raw: unknown, args: unknown, result: string): { change: ReviewChange; body: string } {
  const name = tool.toLowerCase()
  if (name === 'apply_patch' || name === 'patch_file') {
    return { change: 'patch', body: readText(raw, args, ['input', 'patch']) || result }
  }
  if (/write|create/u.test(name)) {
    const content = readStringArg(raw, args, ['content', 'file_text', 'contents', 'text'])
    return { change: 'write', body: content.found ? content.value : result }
  }
  const pairs = editPairs(raw, args)
  if (pairs.length > 0) return { change: 'edit', body: renderPairs(pairs) }
  const content = readText(raw, args, ['file_text', 'content'])
  return { change: 'edit', body: content !== '' ? content : result }
}

function imageAttachment(value: unknown): ReviewImageAttachment | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.attachmentId !== 'string' || record.attachmentId === '') return undefined
  return {
    attachmentId: record.attachmentId,
    mediaType: typeof record.mediaType === 'string' ? record.mediaType : 'image/png',
    bytes: typeof record.bytes === 'number' ? record.bytes : 0,
    width: typeof record.width === 'number' ? record.width : 0,
    height: typeof record.height === 'number' ? record.height : 0,
    ...(typeof record.name === 'string' && record.name !== '' ? { name: record.name } : {}),
  }
}

/** Image blocks appear as `type: 'image'` in message content and `kind: 'image'` in assistant blocks. */
function imagesOf(blocks: unknown): ReviewImageAttachment[] {
  if (!Array.isArray(blocks)) return []
  const images: ReviewImageAttachment[] = []
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    const record = block as Record<string, unknown>
    if (record.type !== 'image' && record.kind !== 'image') continue
    const attachment = imageAttachment(record.attachment)
    if (attachment !== undefined) images.push(attachment)
  }
  return images
}

function resultText(node: FlowEventNode): string {
  const content = node.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => block !== null && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string'
      ? (block as { text: string }).text
      : '')
    .join('\n')
    .trim()
}

function turnKey(turn: number | null): number | null {
  return turn !== null && Number.isFinite(turn) && turn >= 0 ? turn : null
}

function clip(body: string): { body: string; truncated: boolean } {
  if (body.length <= MAX_REVIEW_BODY) return { body, truncated: false }
  return { body: body.slice(0, MAX_REVIEW_BODY), truncated: true }
}

/**
 * Project every file write/edit and every image capture in the loaded window.
 * @param snapshot - live Trajectory snapshot; missing data yields an empty review.
 * @returns turns newest first, with files and images collected per turn.
 */
export function buildFlowReview(snapshot: FlowSnapshot | undefined): FlowReview {
  const turns = new Map<number, { files: Map<string, ReviewFile>; images: ReviewImage[]; seen: Set<string> }>()
  const stateOf = (turn: number) => {
    let state = turns.get(turn)
    if (state === undefined) {
      state = { files: new Map(), images: [], seen: new Set() }
      turns.set(turn, state)
    }
    return state
  }

  const addImage = (turn: number, step: number, attachment: ReviewImageAttachment, tool: string | undefined, seq: number | string): void => {
    const state = stateOf(turn)
    if (state.seen.has(attachment.attachmentId)) return
    state.seen.add(attachment.attachmentId)
    state.images.push({
      kind: 'image',
      id: `image-${turn}-${String(seq)}-${attachment.attachmentId}`,
      turn,
      step,
      name: attachment.name ?? attachment.attachmentId.slice(0, 12),
      attachment,
      ...(tool === undefined ? {} : { tool }),
      status: 'done',
    })
  }

  const addFile = (input: {
    turn: number
    step: number
    path: string
    tool: string
    status: FlowStatus
    change: ReviewChange
    body: string
    seq: number | string
  }): void => {
    if (input.path.trim() === '') return
    const state = stateOf(input.turn)
    const existing = state.files.get(input.path)
    if (existing !== undefined) {
      const clipped = clip(input.body)
      existing.body = clipped.body
      existing.truncated = clipped.truncated
      existing.change = input.change
      existing.tool = input.tool
      existing.status = input.status
      existing.step = input.step
      existing.count += 1
      return
    }
    const clipped = clip(input.body)
    state.files.set(input.path, {
      kind: 'file',
      id: `file-${input.turn}-${String(input.seq)}-${state.files.size}`,
      turn: input.turn,
      step: input.step,
      path: input.path,
      name: baseName(input.path),
      dir: dirName(input.path),
      change: input.change,
      body: clipped.body,
      tool: input.tool,
      status: input.status,
      count: 1,
      truncated: clipped.truncated,
    })
  }

  for (const node of snapshot?.eventNodes ?? []) {
    const turn = turnKey(turnOfNode(node, snapshot?.eventLocations))
    if (turn === null) continue
    const step = stepOfNode(node, snapshot?.eventLocations) ?? 1

    for (const attachment of imagesOf(node.content)) {
      addImage(turn, step, attachment, node.kind === 'tool-result' ? node.name : undefined, node.seq)
    }
    for (const attachment of imagesOf(node.blocks)) {
      addImage(turn, step, attachment, 'assistant', `${node.seq}-a`)
    }

    if (node.kind !== 'tool-result') continue
    const tool = (node.name ?? '').toLowerCase()
    if (!FILE_TOOL_RE.test(tool)) continue
    const raw = node.call?.argsRaw
    const args = node.args
    const path = pathOf(raw, args)
    const result = resultText(node)
    if ((tool === 'apply_patch' || tool === 'patch_file') && path === '') {
      const paths = patchPaths(raw, args)
      const patch = readText(raw, args, ['input', 'patch']) || result
      for (const [index, path] of paths.entries()) {
        addFile({
          turn,
          step,
          path,
          tool: node.name ?? tool,
          status: node.isError === true ? 'error' : 'done',
          change: 'patch',
          body: patch,
          seq: `${node.seq}-${index}`,
        })
      }
      continue
    }
    const { change, body } = fileBody(tool, raw, args, result)
    addFile({
      turn,
      step,
      path,
      tool: node.name ?? tool,
      status: node.isError === true ? 'error' : 'done',
      change,
      body,
      seq: node.seq,
    })
  }

  for (const call of snapshot?.runningCalls ?? []) {
    const turn = turnKey(call.turn ?? null)
    if (turn === null) continue
    const tool = (call.name ?? '').toLowerCase()
    if (!FILE_TOOL_RE.test(tool)) continue
    const raw = call.argsRaw
    const path = pathOf(raw, call.args)
    if ((tool === 'apply_patch' || tool === 'patch_file') && path === '') {
      const paths = patchPaths(raw, call.args)
      const patch = readText(raw, call.args, ['input', 'patch'])
      for (const [index, path] of paths.entries()) {
        addFile({
          turn,
          step: typeof call.step === 'number' ? call.step : 1,
          path,
          tool: call.name ?? tool,
          status: 'running',
          change: 'patch',
          body: patch,
          seq: `run-${call.callId ?? path}-${index}`,
        })
      }
      continue
    }
    const { change, body } = fileBody(tool, raw, call.args, '')
    addFile({
      turn,
      step: typeof call.step === 'number' ? call.step : 1,
      path,
      tool: call.name ?? tool,
      status: 'running',
      change,
      body,
      seq: `run-${call.callId ?? path}`,
    })
  }

  const partial = snapshot?.partial
  if (partial !== undefined && partial !== null) {
    const turn = turnKey(partial.turn ?? null)
    if (turn !== null) {
      for (const attachment of imagesOf(partial.blocks)) {
        addImage(turn, typeof partial.step === 'number' ? partial.step : 1, attachment, 'assistant', `partial-${attachment.attachmentId}`)
      }
    }
  }

  const reviewTurns: ReviewTurn[] = [...turns.entries()]
    .sort((left, right) => right[0] - left[0])
    .map(([turn, state]) => ({
      turn,
      files: [...state.files.values()],
      images: state.images,
    }))
  return {
    turns: reviewTurns,
    fileCount: reviewTurns.reduce((sum, turn) => sum + turn.files.length, 0),
    imageCount: reviewTurns.reduce((sum, turn) => sum + turn.images.length, 0),
  }
}
