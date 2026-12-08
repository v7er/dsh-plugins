/**
 * Block parser for the Markdown the flow writes into detail bodies.
 *
 * The renderer lives in `flow-view.ts`; this half stays pure so it can be tested
 * without React or the host runtime.
 */

export type FlowMdBlock =
  | { kind: 'code'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'rule' }
  | { kind: 'para'; text: string }

// The subset the flow writes: fences, headings, lists, quotes, rules, prose.
// shortcut: no tables, images, or nested emphasis; add them when detail bodies start using them.
export function parseFlowMarkdown(source: string): FlowMdBlock[] {
  const lines = source.replace(/\r\n?/gu, '\n').split('\n')
  const blocks: FlowMdBlock[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  const flushParagraph = (): void => {
    if (paragraph.length === 0) return
    blocks.push({ kind: 'para', text: paragraph.join('\n') })
    paragraph = []
  }
  const flushList = (): void => {
    if (list === null) return
    blocks.push({ kind: 'list', ordered: list.ordered, items: list.items })
    list = null
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const fence = /^\s*(```|~~~)/u.exec(line)
    if (fence !== null) {
      flushParagraph()
      flushList()
      const body: string[] = []
      index += 1
      while (index < lines.length && !lines[index].trimStart().startsWith(fence[1])) {
        body.push(lines[index])
        index += 1
      }
      blocks.push({ kind: 'code', text: body.join('\n') })
      continue
    }
    if (line.trim() === '') {
      flushParagraph()
      flushList()
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/u.exec(line)
    if (heading !== null) {
      flushParagraph()
      flushList()
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] })
      continue
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/u.test(line)) {
      flushParagraph()
      flushList()
      blocks.push({ kind: 'rule' })
      continue
    }
    const item = /^\s*([-*+]|\d+[.)])\s+(.*)$/u.exec(line)
    if (item !== null) {
      flushParagraph()
      const ordered = /\d/u.test(item[1])
      if (list === null || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push(item[2])
      continue
    }
    const quote = /^\s*>\s?(.*)$/u.exec(line)
    if (quote !== null) {
      flushParagraph()
      flushList()
      blocks.push({ kind: 'quote', text: quote[1] })
      continue
    }
    flushList()
    paragraph.push(line)
  }
  flushParagraph()
  flushList()
  return blocks
}
