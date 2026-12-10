/**
 * Small, dependency-free Markdown renderer for the knowledge base.
 *
 * It renders a safe subset of GitHub-flavored Markdown to HTML. Raw HTML is
 * escaped, links are scheme-checked, and Mermaid fences are returned separately
 * so the client can draw them with Mermaid's own renderer.
 */

export interface Heading {
  level: number
  id: string
  text: string
  line: number
}

export interface RenderOptions {
  /** Resolve an image source relative to the current note. */
  resolveAsset?: (source: string) => string
}

export interface RenderedMarkdown {
  html: string
  diagrams: string[]
  headings: Heading[]
}

const PLACEHOLDER = '\u0000'
const ALERTS = new Set(['note', 'tip', 'important', 'warning', 'caution'])

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeUrl(value: string, image = false): string {
  const url = value.trim().replace(/^(?:<|&lt;)|(?:>|&gt;)$/g, '')
  if (url === '') return ''
  if (url.startsWith('#') || url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return url
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(url)
  if (match === null) return url
  const scheme = match[1].toLowerCase()
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') return url
  if (image && scheme === 'data') return url.startsWith('data:image/') ? url : ''
  return ''
}

function plainText(value: string): string {
  return value
    .replace(/`([^`]*)`/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, label?: string) => label ?? target)
    .trim()
}

function slug(value: string, used: Map<string, number>): string {
  const base = plainText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    || 'section'
  const seen = used.get(base) ?? 0
  used.set(base, seen + 1)
  return seen === 0 ? base : `${base}-${seen + 1}`
}

function renderInline(source: string, options: RenderOptions, tokens: string[]): string {
  const keep = (html: string): string => {
    const index = tokens.push(html) - 1
    return `${PLACEHOLDER}${index}${PLACEHOLDER}`
  }

  let text = source.replace(/`([^`\n]+)`/g, (_match, code: string) => keep(`<code>${escapeHtml(code)}</code>`))

  text = escapeHtml(text)
  text = text.replace(/\\([\\`*_[\]{}()#+\-.!>~])/g, '$1')

  text = text.replace(/!\[([^\]]*)\]\((&lt;.*?&gt;|[^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_match, alt: string, raw: string, title?: string) => {
    const sourceUrl = safeUrl(raw, true)
    if (sourceUrl === '') return escapeHtml(alt)
    const resolved = options.resolveAsset === undefined ? sourceUrl : options.resolveAsset(sourceUrl)
    const titleAttr = title === undefined ? '' : ` title="${title}"`
    return keep(`<img src="${escapeHtml(resolved)}" alt="${alt}" loading="lazy"${titleAttr}>`)
  })

  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, label?: string) => {
    const name = label ?? target
    return keep(`<a class="kb-wikilink" href="#" data-wikilink="${target}">${name}</a>`)
  })

  text = text.replace(/\[([^\]]+)\]\((&lt;.*?&gt;|[^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_match, label: string, raw: string, title?: string) => {
    const href = safeUrl(raw)
    if (href === '') return label
    const titleAttr = title === undefined ? '' : ` title="${title}"`
    if (/\.md(?:#.*)?$/i.test(href) && /^[a-z][a-z0-9+.-]*:/i.test(href) === false) {
      return keep(`<a class="kb-link kb-note-link" href="#" data-note-link="${escapeHtml(href)}"${titleAttr}>${label}</a>`)
    }
    const external = /^https?:/i.test(href) ? ' target="_blank" rel="noreferrer noopener"' : ''
    return keep(`<a class="kb-link" href="${escapeHtml(href)}"${external}${titleAttr}>${label}</a>`)
  })

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
  text = text.replace(/ {2,}\n/g, '<br>')

  return text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => tokens[Number(index)] ?? '')
}

interface ParseState {
  options: RenderOptions
  diagrams: string[]
  headings: Heading[]
  usedHeadings: Map<string, number>
}

function isFence(line: string): RegExpExecArray | null {
  return /^\s*(```+|~~~+)\s*([\w-]*)\s*$/.exec(line)
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)
}

function startsBlock(line: string): boolean {
  return /^\s*(#{1,6})\s+/.test(line)
    || /^\s*>/.test(line)
    || /^\s*([-*+]|\d+[.)])\s+/.test(line)
    || /^\s*---+\s*$/.test(line)
    || /^\s*\*\*\*+\s*$/.test(line)
    || /^\s*___+\s*$/.test(line)
    || isFence(line) !== null
    || /^\s*\|.*\|\s*$/.test(line)
}

function splitCells(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let escaped = false
  for (const char of trimmed) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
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

function renderList(lines: string[], start: number, state: ParseState): { html: string; next: number } {
  const first = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[start])
  if (first === null) return { html: '', next: start + 1 }
  const indent = first[1].length
  const ordered = /\d/.test(first[2])
  const items: string[] = []
  let index = start

  while (index < lines.length) {
    const match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[index])
    if (match === null || match[1].length !== indent || /\d/.test(match[2]) !== ordered) break
    let body = match[3]
    const continuation: string[] = []
    index += 1
    while (index < lines.length) {
      const line = lines[index]
      if (line.trim() === '') {
        const next = lines[index + 1] ?? ''
        if (next.trim() === '') {
          index += 1
          continue
        }
        const nextLeading = /^\s*/.exec(next)?.[0].length ?? 0
        if (nextLeading <= indent) break
        continuation.push('')
        index += 1
        continue
      }
      const leading = /^\s*/.exec(line)?.[0].length ?? 0
      if (leading <= indent && /^(\s*)([-*+]|\d+[.)])\s+/.test(line)) break
      if (leading <= indent && !/^\s{2,}/.test(line)) {
        body += `\n${line.trim()}`
        index += 1
        continue
      }
      continuation.push(line.slice(Math.min(line.length, indent + 2)))
      index += 1
    }

    const task = /^\[([ xX])\]\s+(.*)$/.exec(body)
    let content: string
    if (task !== null) {
      const checked = task[1].toLowerCase() === 'x'
      content = `<label class="kb-task"><input type="checkbox" disabled${checked ? ' checked' : ''}><span>${renderInline(task[2], state.options, [])}</span></label>`
    } else {
      content = renderInline(body, state.options, [])
    }
    if (continuation.length > 0) {
      const nested = renderBlocks(continuation, 0, state)
      content += nested.html
    }
    items.push(`<li>${content}</li>`)
  }

  return {
    html: ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`,
    next: index,
  }
}

function renderBlocks(lines: string[], start: number, state: ParseState): { html: string; next: number } {
  let index = start
  let output = ''

  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '') {
      index += 1
      continue
    }

    const fence = isFence(line)
    if (fence !== null) {
      const marker = fence[1]
      const language = fence[2].toLowerCase()
      const body: string[] = []
      index += 1
      while (index < lines.length && !new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`).test(lines[index])) {
        body.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      if (language === 'mermaid') {
        const diagram = body.join('\n')
        state.diagrams.push(diagram)
        output += `<div class="kb-diagram" data-diagram="${state.diagrams.length - 1}"></div>`
      } else {
        const langClass = language === '' ? '' : ` class="language-${escapeHtml(language)}"`
        output += `<pre><code${langClass}>${escapeHtml(body.join('\n'))}</code></pre>`
      }
      continue
    }

    const heading = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading !== null) {
      const level = heading[1].length
      const id = slug(heading[2], state.usedHeadings)
      state.headings.push({ level, id, text: plainText(heading[2]), line: index })
      const tokens: string[] = []
      output += `<h${level} id="${id}">${renderInline(heading[2], state.options, tokens)}</h${level}>`
      index += 1
      continue
    }

    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      output += '<hr>'
      index += 1
      continue
    }

    if (/^\s*>/.test(line)) {
      const quoted: string[] = []
      while (index < lines.length && (/^\s*>/.test(lines[index]) || lines[index].trim() === '')) {
        if (lines[index].trim() === '' && !/^\s*>/.test(lines[index + 1] ?? '')) break
        quoted.push(lines[index].replace(/^\s*>\s?/, ''))
        index += 1
      }
      const alert = /^\[!(note|tip|important|warning|caution)\]\s*(.*)$/i.exec(quoted[0] ?? '')
      if (alert !== null && ALERTS.has(alert[1].toLowerCase())) {
        quoted[0] = alert[2]
        const kind = alert[1].toLowerCase()
        output += `<div class="kb-callout kb-callout-${kind}"><div class="kb-callout-label">${kind}</div>${renderBlocks(quoted, 0, state).html}</div>`
      } else {
        output += `<blockquote>${renderBlocks(quoted, 0, state).html}</blockquote>`
      }
      continue
    }

    const listMatch = /^(\s*)([-*+]|\d+[.)])\s+/.exec(line)
    if (listMatch !== null) {
      const list = renderList(lines, index, state)
      output += list.html
      index = list.next
      continue
    }

    if (line.includes('|') && isTableSeparator(lines[index + 1] ?? '')) {
      const header = splitCells(line)
      const alignments = splitCells(lines[index + 1]).map(cell => {
        if (/^:-+:$/.test(cell)) return 'center'
        if (/^:-+$/.test(cell)) return 'left'
        if (/^-+:$/.test(cell)) return 'right'
        return ''
      })
      const rows: string[][] = []
      index += 2
      while (index < lines.length && lines[index].trim() !== '' && lines[index].includes('|')) {
        rows.push(splitCells(lines[index]))
        index += 1
      }
      const cell = (tag: 'th' | 'td', content: string, column: number): string => {
        const align = alignments[column] ?? ''
        return `<${tag}${align === '' ? '' : ` style="text-align:${align}"`}>${renderInline(content, state.options, [])}</${tag}>`
      }
      output += `<div class="kb-table-wrap"><table><thead><tr>${header.map((value, column) => cell('th', value, column)).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${header.map((_value, column) => cell('td', row[column] ?? '', column)).join('')}</tr>`).join('')}</tbody></table></div>`
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length && lines[index].trim() !== '' && (paragraph.length === 0 || !startsBlock(lines[index]))) {
      paragraph.push(lines[index].trim())
      index += 1
    }
    output += `<p>${renderInline(paragraph.join('\n'), state.options, [])}</p>`
  }

  return { html: output, next: index }
}

export function renderMarkdown(source: string, options: RenderOptions = {}): RenderedMarkdown {
  const normalized = source.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
  const withoutFrontmatter = /^---\n[\s\S]*?\n---\n/.test(normalized)
    ? normalized.replace(/^---\n[\s\S]*?\n---\n/, '')
    : normalized
  const state: ParseState = {
    options,
    diagrams: [],
    headings: [],
    usedHeadings: new Map(),
  }
  const { html } = renderBlocks(withoutFrontmatter.split('\n'), 0, state)
  return { html, diagrams: state.diagrams, headings: state.headings }
}
