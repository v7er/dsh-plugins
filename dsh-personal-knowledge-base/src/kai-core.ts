/**
 * Pure helpers for Mr. Kai: frontmatter, Practice Forms, and the deployment ledger.
 *
 * The host owns file access. This module only moves text, so every rule here is
 * testable without a vault or network.
 */
import { createHash } from 'node:crypto'

export { speechSegments, isVietnamese } from './kai-speech.ts'
export type { SpeechSegment } from './kai-speech.ts'

export type FrontmatterValue = string | number | boolean | string[]
export type Frontmatter = Record<string, FrontmatterValue>

export const DEPLOYMENT_STAGES = ['captured', 'primed', 'rehearsed', 'deployed', 'consolidated'] as const
export type DeploymentStage = typeof DEPLOYMENT_STAGES[number]

export interface DeploymentItem {
  id: string
  item: string
  stage: DeploymentStage
  source: string
  attempts: number
  updatedAt: string
  note: string
}

export interface PracticePrompt {
  section: string
  text: string
  item?: string
}

function lines(value: string): string[] {
  return value.replace(/\r\n?/g, '\n').split('\n')
}

function splitInline(value: string): string[] {
  const parts: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index] ?? ''
    if (quote !== null) {
      current += char
      if (char === quote && value[index - 1] !== '\\') quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ',') {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim() !== '') parts.push(current.trim())
  return parts.map(part => part.replace(/^['"]|['"]$/g, '').trim()).filter(part => part !== '')
}

function parseScalar(raw: string): FrontmatterValue {
  const value = raw.trim()
  if (value === '') return ''
  if (value.startsWith('[') && value.endsWith(']')) return splitInline(value.slice(1, -1))
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value)
      if (typeof parsed === 'string') return parsed
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'")
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+$/.test(value)) return Number(value)
  return value
}

function serializeValue(value: FrontmatterValue): string {
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return `[${value.map(entry => JSON.stringify(entry)).join(', ')}]`
}

export function splitFrontmatter(content: string): { frontmatter: string; body: string; has: boolean } {
  if (!content.startsWith('---\n') && !content.startsWith('---\r\n')) {
    return { frontmatter: '', body: content, has: false }
  }
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)
  if (match === null) return { frontmatter: '', body: content, has: false }
  return { frontmatter: match[1] ?? '', body: content.slice(match[0].length), has: true }
}

export function parseFrontmatter(content: string): Frontmatter {
  const { frontmatter, has } = splitFrontmatter(content)
  if (!has) return {}
  const value: Frontmatter = {}
  for (const line of lines(frontmatter)) {
    const match = /^([A-Za-z0-9_.-]+):(?:\s*(.*))?$/.exec(line)
    if (match === null) continue
    value[match[1] ?? ''] = parseScalar(match[2] ?? '')
  }
  return value
}

export function bodyOf(content: string): string {
  return splitFrontmatter(content).body
}

/** Set or remove top-level frontmatter fields without touching the rest of the file. */
export function setFrontmatterFields(content: string, fields: Record<string, FrontmatterValue | null>): string {
  const split = splitFrontmatter(content)
  const existing = split.has ? lines(split.frontmatter) : []
  const updated: string[] = []
  for (const line of existing) {
    const match = /^([A-Za-z0-9_.-]+):/.exec(line)
    if (match === null) {
      updated.push(line)
      continue
    }
    const key = match[1] ?? ''
    if (!Object.hasOwn(fields, key)) {
      updated.push(line)
      continue
    }
    const value = fields[key]
    if (value !== null && value !== undefined) updated.push(`${key}: ${serializeValue(value)}`)
  }
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) continue
    if (existing.some(line => new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`).test(line))) continue
    updated.push(`${key}: ${serializeValue(value)}`)
  }
  if (updated.length === 0) return split.has ? split.body.replace(/^\n/, '') : split.body
  const suffix = split.has ? split.body : split.body
  return `---\n${updated.join('\n')}\n---\n${suffix}`
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

export function itemId(item: string): string {
  return `item_${createHash('sha1').update(item.trim().toLocaleLowerCase(), 'utf8').digest('hex').slice(0, 10)}`
}

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug === '' ? 'source' : slug
}

function heading(line: string): { level: number; title: string } | null {
  const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
  if (match === null) return null
  return { level: (match[1] ?? '#').length, title: (match[2] ?? '').trim() }
}

/** Append a block, keeping exactly one blank line between the old and new content. */
export function appendBlock(body: string, content: string): string {
  const clean = content.replace(/^\s*\n/, '').replace(/\s+$/, '')
  if (clean === '') return body
  return `${body.replace(/\s+$/, '')}\n\n${clean}\n`
}

/** Replace the content under a heading, or append the section when it is missing. */
export function replaceSection(body: string, targetHeading: string, content: string): string {
  const wanted = targetHeading.trim().replace(/^#{1,6}\s+/, '').toLocaleLowerCase()
  const all = lines(body)
  const start = all.findIndex(line => heading(line)?.title.toLocaleLowerCase() === wanted)
  if (start === -1) {
    const added = `${targetHeading.trim().startsWith('#') ? targetHeading.trim() : `## ${targetHeading.trim()}`}\n\n${content.trim()}\n`
    return appendBlock(body, added)
  }
  const level = heading(all[start] ?? '')?.level ?? 2
  let end = all.length
  for (let index = start + 1; index < all.length; index += 1) {
    const next = heading(all[index] ?? '')
    if (next !== null && next.level <= level) {
      end = index
      break
    }
  }
  const before = all.slice(0, start + 1)
  const after = all.slice(end)
  const replaced = [...before, '', content.trim(), '', ...after].join('\n')
  return `${replaced.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '')}\n`
}

/** Extract terms from a vocabulary section, with bold terms as the primary signal. */
export function extractTargetItems(body: string, frontmatter: Frontmatter = {}): string[] {
  const declared = frontmatter.target_items
  if (Array.isArray(declared)) return cleanTerms(declared)
  const found: string[] = []
  let inSection = false
  let sectionLevel = 0
  for (const line of lines(body)) {
    const current = heading(line)
    if (current !== null) {
      if (inSection && current.level <= sectionLevel) inSection = false
      if (/vocab|phrase|frame|target|lexis|expression/i.test(current.title)) {
        inSection = true
        sectionLevel = current.level
      }
      continue
    }
    if (!inSection) continue
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line)
    if (bullet === null) continue
    const text = bullet[1] ?? ''
    const bold = [...text.matchAll(/\*\*([^*]+)\*\*/g)].map(match => match[1] ?? '')
    if (bold.length > 0) {
      found.push(...bold)
      continue
    }
    const code = [...text.matchAll(/`([^`]+)`/g)].map(match => match[1] ?? '')
    if (code.length > 0) {
      found.push(...code)
      continue
    }
    const bare = text.split(/\s+[\u2014\u2013-]\s+|\s+-\s+/)[0]?.replace(/[.,;:]+$/, '').trim() ?? ''
    if (bare !== '') found.push(bare)
  }
  if (found.length > 0) return cleanTerms(found)
  const fallback = [...body.matchAll(/\*\*([^*]+)\*\*/g)].map(match => match[1] ?? '')
  return cleanTerms(fallback)
}

function cleanTerms(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    const term = raw.replace(/`/g, '').replace(/\s+/g, ' ').trim()
    if (term === '' || term.length > 90) continue
    const key = term.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(term)
    if (result.length >= 24) break
  }
  return result
}

function sentenceFor(body: string, term: string): string | null {
  const plain = body
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/[*_`>]/g, '')
  const sentences = plain
    .split(/(?<=[.!?])\s+|\n+/)
    .map(sentence => sentence.replace(/\s+/g, ' ').trim())
    .filter(sentence => sentence.length >= 12 && sentence.length <= 260)
  return sentences.find(sentence => sentence.toLocaleLowerCase().includes(term.toLocaleLowerCase())) ?? null
}

function clozeFor(sentence: string, term: string): string {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return sentence.replace(new RegExp(escaped, 'iu'), '________')
}

export interface PracticeInput {
  title: string
  sourceNotePath: string
  body: string
  language: string
  helperLanguage: string
  targetItems?: string[]
}

export interface PracticeOutput {
  content: string
  items: string[]
}

/** Build the deterministic Practice Form Markdown for a source note. */
export function compilePracticeForm(input: PracticeInput): PracticeOutput {
  const items = cleanTerms(input.targetItems ?? extractTargetItems(input.body))
  const title = input.title.trim() === '' ? 'Source note' : input.title.trim()
  const sourceTitle = input.sourceNotePath.replace(/\.(md|markdown)$/i, '').split('/').pop() ?? input.sourceNotePath
  const examples: string[] = []
  for (const item of items) {
    const sentence = sentenceFor(input.body, item)
    if (sentence !== null && !examples.includes(sentence)) examples.push(sentence)
  }
  if (examples.length === 0) examples.push(`Read the note "${title}" aloud and summarise its main idea.`)
  const id = `form_${createHash('sha1').update(`${input.sourceNotePath}\n${items.join('\n')}`).digest('hex').slice(0, 10)}`
  const frontmatter: Frontmatter = {
    id,
    source_note: `[[${sourceTitle}]]`,
    language: input.language,
    helper_language: input.helperLanguage,
    target_items: items,
  }
  const shadowing = examples.slice(0, 6).map(example => `- "${example.replace(/"/g, '\\"')}"`).join('\n')
  const guided = (items.length > 0 ? items : ['the main idea'])
    .slice(0, 10)
    .map(item => `- Explain in your own words how the note uses **${item}**.`)
    .join('\n')
  const clozeItems = items.slice(0, 10).map(item => {
    const sentence = sentenceFor(input.body, item) ?? `Use the phrase "${item}" in a sentence about this note.`
    return `- ${clozeFor(sentence, item)}`
  })
  const cloze = (clozeItems.length > 0 ? clozeItems : ['- Summarise the note without looking at it.']).join('\n')
  const roleplay = (items.length > 0 ? items : ['the main idea'])
    .slice(0, 10)
    .map(item => `- Start a short roleplay with Mr. Kai and use **${item}** naturally.`)
    .join('\n')
  const content = setFrontmatterFields([
    `# Practice Form: ${title}`,
    '',
    '## 1. Shadowing & Pronunciation',
    shadowing,
    '',
    '## 2. Guided Speaking Prompt',
    guided,
    '',
    '## 3. Cloze & Reformulation',
    cloze,
    '',
    '## 4. Roleplay',
    roleplay,
    '',
  ].join('\n'), frontmatter)
  return { content, items }
}

export function parsePracticeForm(content: string): PracticePrompt[] {
  const body = bodyOf(content)
  const prompts: PracticePrompt[] = []
  let section = 'Practice'
  for (const line of lines(body)) {
    const current = heading(line)
    if (current !== null) {
      section = current.title.replace(/^\d+\.\s*/, '')
      continue
    }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line)
    if (bullet === null) continue
    const text = (bullet[1] ?? '').trim()
    if (text !== '') prompts.push({ section, text })
  }
  return prompts
}

/** Parse the Markdown table in deployment-ledger.md. */
export function parseDeploymentLedger(content: string): DeploymentItem[] {
  const items: DeploymentItem[] = []
  for (const line of lines(bodyOf(content))) {
    if (!line.trim().startsWith('|')) continue
    const cells = splitTableRow(line)
    if (cells.length < 6) continue
    if (cells[0] === 'id' || /^-+$/.test(cells[0] ?? '')) continue
    const stage = cells[2] ?? ''
    if (!(DEPLOYMENT_STAGES as readonly string[]).includes(stage)) continue
    items.push({
      id: cells[0] ?? '',
      item: cells[1] ?? '',
      stage: stage as DeploymentStage,
      source: cells[3] ?? '',
      attempts: Number(cells[4] ?? '0') || 0,
      updatedAt: cells[5] ?? '',
      note: cells[6] ?? '',
    })
  }
  return items
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index] ?? ''
    if (char === '\\' && index + 1 < trimmed.length) {
      current += trimmed[index + 1] ?? ''
      index += 1
      continue
    }
    if (char === '|') {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

function cell(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
}

export function renderDeploymentLedger(items: DeploymentItem[], now = new Date().toISOString()): string {
  const header = [
    '| id | item | stage | source | attempts | updated | note |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]
  const rows = items.map(entry => `| ${[
    entry.id,
    entry.item,
    entry.stage,
    entry.source,
    String(entry.attempts),
    entry.updatedAt,
    entry.note,
  ].map(cell).join(' | ')} |`)
  return setFrontmatterFields([
    '# Deployment Ledger',
    '',
    'Language items move from captured to consolidated. Mr. Kai updates the stage after a drill or a live conversation.',
    '',
    ...header,
    ...rows,
    '',
  ].join('\n'), { type: 'deployment-ledger', updated_at: now })
}

/** A successful attempt advances at most one stage. Failed attempts leave the stage alone. */
export function advanceStage(current: DeploymentStage, mode: string, success: boolean): DeploymentStage {
  if (!success) return current
  const index = DEPLOYMENT_STAGES.indexOf(current)
  if (mode === 'advance') {
    return DEPLOYMENT_STAGES[Math.min(index + 1, DEPLOYMENT_STAGES.length - 1)] ?? current
  }
  const targets: Record<string, DeploymentStage> = {
    review: 'primed',
    drill: 'rehearsed',
    conversation: 'deployed',
    spaced: 'consolidated',
  }
  const needed = targets[mode]
  if (needed === undefined) return current
  const neededIndex = DEPLOYMENT_STAGES.indexOf(needed)
  return index < neededIndex ? needed : current
}

/** Merge captured items into the ledger without duplicating ids. */
export function addLedgerItems(
  existing: DeploymentItem[],
  items: Array<{ item: string; source: string }>,
  now = new Date().toISOString(),
): { items: DeploymentItem[]; added: number } {
  const byId = new Map(existing.map(entry => [entry.id, entry]))
  let added = 0
  for (const entry of items) {
    const id = itemId(entry.item)
    if (byId.has(id)) continue
    byId.set(id, {
      id,
      item: entry.item,
      stage: 'captured',
      source: entry.source,
      attempts: 0,
      updatedAt: now,
      note: '',
    })
    added += 1
  }
  return { items: [...byId.values()], added }
}


